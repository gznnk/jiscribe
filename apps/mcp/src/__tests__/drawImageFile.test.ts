// The document tools on an image carrying its diagram (.jis.png / .jis.svg): the
// document is read out of the image, and a change has the host's drawer draw it
// afresh and replaces the image with the drawing and the document together.
//
// No browser is opened: the runtime's launchViewer stands in for it and connects
// a ws client where each window would have connected. The drawer's stand-in
// answers a drawDoc with a blank image of the format carrying the document it
// was sent and a marker of its own, so what is written can be told to be its
// drawing.

import { mkdtemp, readFile, rm, symlink, writeFile } from "node:fs/promises";
import http from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";

import type { CanvasDoc } from "@jiscribe/doc";
import { insertPngTextChunk, readPngTextChunk } from "@jiscribe/doc";
import {
	embedCanvasImageSource,
	readCanvasImageSource,
	type CanvasImageFormat,
} from "@jiscribe/doc-tools/file";
import {
	afterAll,
	afterEach,
	beforeAll,
	beforeEach,
	describe,
	expect,
	it,
	vi,
	type Mock,
} from "vitest";
import WebSocket from "ws";

import { readSessionToken } from "./hostSession";
import { connectMcpTestClient, type McpTestClient } from "./mcpTestClient";
import { VIEWER_STUB_HTML } from "./viewerStubHtml";
import type { BrowserOpenOptions } from "../host/openBrowser";
import { DRAWER_IDLE_MS } from "../runtime";
import { createJiscribeMcpRuntime, type JiscribeMcpRuntime } from "../server";
import {
	isDrawerViewerSearch,
	type CanvasHostServerMessage,
	type DrawDocOp,
} from "../shared/canvasHostProtocol";

/** A 1x1 transparent PNG carrying no text chunk */
const BLANK_PNG = new Uint8Array(
	Buffer.from(
		"iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
		"base64",
	),
);

/** An SVG with the empty source element the canvas's export writes */
const BLANK_SVG = new TextEncoder().encode(
	'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1 1"><metadata><jiscribe:source xmlns:jiscribe="https://jiscribe.dev/ns/canvas" data-jiscribe-version="1"></jiscribe:source></metadata><rect width="1" height="1"/></svg>',
);

/** The PNG text chunk the drawer's stand-in marks its drawings with */
const DRAWN_BY_KEYWORD = "drawn-by";

/** A document of the given objects, as a file would hold it */
const toCanvasDoc = (root: Record<string, unknown>[]): CanvasDoc =>
	JSON.parse(JSON.stringify({ version: 1, root })) as CanvasDoc;

/** A document with one box, the starting point of most images here */
const startDoc = (): CanvasDoc =>
	toCanvasDoc([
		{ id: "box", type: "rect", x: 40, y: 40, width: 160, height: 80 },
	]);

/** What the drawer's stand-in does, set per test */
type DrawerBehaviour = {
	/**
	 * `draw` answers with an image carrying the document; `hold` never answers;
	 * `sourceless` answers with an image that carries no document and cannot take
	 * one (an SVG with no source element, bytes that are no PNG)
	 */
	mode: "draw" | "hold" | "sourceless";
	/** The text a drawing answers with: the placeholder sentence, or "" */
	answerText: string;
	/** How long the drawer takes to connect once launched (milliseconds) */
	connectDelayMs: number;
	/** When set, the drawer's launch fails with this reason and nothing connects */
	launchFailure: string | null;
	/** Run when a drawDoc arrives, before it is answered */
	onDraw: ((op: DrawDocOp, origin: string) => Promise<void>) | null;
};

/** One window a launch connected */
type FakeWindow = {
	kind: "drawer" | "headless" | "visible";
	socket: WebSocket;
	/** Every frame the host sent it, in order */
	frames: CanvasHostServerMessage[];
};

let viewerRoot: string;
let imageDir: string;
let canvasDir: string;
let drawer: DrawerBehaviour;
let windows: FakeWindow[];
let runtime: JiscribeMcpRuntime;
let launchViewer: Mock<
	(url: string, browserOptions: BrowserOpenOptions) => void
>;
let client: McpTestClient;
const previousEnv: Record<string, string | undefined> = {};

/** The drawing the drawer's stand-in answers a drawDoc with */
const drawFakeImage = (op: DrawDocOp): Uint8Array => {
	if (drawer.mode === "sourceless") {
		return op.format === "svg"
			? new TextEncoder().encode('<svg xmlns="http://www.w3.org/2000/svg"/>')
			: new TextEncoder().encode("not a png");
	}
	const doc = JSON.parse(op.docText) as CanvasDoc;
	if (op.format === "svg") {
		return embedCanvasImageSource(BLANK_SVG, "svg", doc);
	}
	return embedCanvasImageSource(
		insertPngTextChunk(BLANK_PNG, DRAWN_BY_KEYWORD, "fake-drawer"),
		"png",
		doc,
	);
};

/**
 * Connects in place of the window launchViewer was asked for, carrying the
 * query the launch URL has. A viewer answers every handleOpRequest with "answered
 * by the viewer"; the drawer draws a drawDoc as `drawer` says and answers
 * anything else with "answered by the drawer", which no test is to see
 */
const connectWindow = async (
	launchUrl: string,
	kind: FakeWindow["kind"],
	delayMs: number,
): Promise<void> => {
	await new Promise((resolve) => setTimeout(resolve, delayMs));
	const parsedUrl = new URL(launchUrl);
	const token = await readSessionToken(parsedUrl.origin);
	const extraQuery =
		parsedUrl.search === "" ? "" : `&${parsedUrl.search.slice(1)}`;
	const socket = new WebSocket(
		`${parsedUrl.origin.replace("http", "ws")}/ws?token=${token}${extraQuery}`,
	);
	const window: FakeWindow = { kind, socket, frames: [] };
	windows.push(window);
	const answer = (requestId: string, fields: Record<string, unknown>) => {
		socket.send(
			JSON.stringify({ type: "handleOpResult", requestId, ...fields }),
		);
	};
	socket.on("message", (data) => {
		const frame = JSON.parse(String(data)) as CanvasHostServerMessage;
		window.frames.push(frame);
		if (frame.type === "closeViewer") {
			socket.close();
		} else if (frame.type === "flushEdits") {
			socket.send(
				JSON.stringify({ type: "flushed", requestId: frame.requestId }),
			);
		} else if (frame.type === "handleOpRequest") {
			const { op, requestId } = frame;
			if (kind !== "drawer") {
				answer(requestId, { ok: true, text: "answered by the viewer" });
				return;
			}
			if (op.kind !== "drawDoc") {
				answer(requestId, { ok: true, text: "answered by the drawer" });
				return;
			}
			void (async () => {
				await drawer.onDraw?.(op, parsedUrl.origin);
				if (drawer.mode === "hold") {
					return;
				}
				answer(requestId, {
					ok: true,
					text: drawer.answerText,
					exportedImageBase64: Buffer.from(drawFakeImage(op)).toString(
						"base64",
					),
				});
			})();
		}
	});
	await new Promise<void>((resolve, reject) => {
		socket.once("open", resolve);
		socket.once("error", reject);
	});
};

/** The windows of one kind connected so far */
const windowsOf = (kind: FakeWindow["kind"]): FakeWindow[] =>
	windows.filter((window) => window.kind === kind);

/** The drawDoc requests every window was sent, in order */
const drawRequests = (window: FakeWindow): DrawDocOp[] =>
	window.frames.flatMap((frame) =>
		frame.type === "handleOpRequest" && frame.op.kind === "drawDoc"
			? [frame.op]
			: [],
	);

/** Writes an image carrying `doc` into imageDir and returns its path */
const writeImage = async (
	fileName: string,
	format: CanvasImageFormat,
	doc: CanvasDoc,
): Promise<string> => {
	const imagePath = join(imageDir, fileName);
	await writeFile(
		imagePath,
		embedCanvasImageSource(
			format === "png" ? BLANK_PNG : BLANK_SVG,
			format,
			doc,
		),
	);
	return imagePath;
};

/** The document an image on disk carries, parsed */
const readEmbeddedDoc = async (
	imagePath: string,
	format: CanvasImageFormat,
): Promise<CanvasDoc> => {
	const text = readCanvasImageSource(await readFile(imagePath), format);
	if (text === null) {
		throw new Error(`${imagePath} carries no document`);
	}
	return JSON.parse(text) as CanvasDoc;
};

/** Reads one URL off a host over a connection of its own, for its status and body */
const fetchFromHost = async (
	url: string,
): Promise<{ status: number; body: string }> =>
	await new Promise((resolve, reject) => {
		const request = http.get(url, { agent: false }, (response) => {
			let body = "";
			response.setEncoding("utf8");
			response.on("data", (chunk: string) => {
				body += chunk;
			});
			response.on("end", () => {
				resolve({ status: response.statusCode ?? 0, body });
			});
		});
		request.on("error", reject);
	});

beforeAll(async () => {
	viewerRoot = await mkdtemp(join(tmpdir(), "jiscribe-mcp-viewer-"));
	await writeFile(join(viewerRoot, "index.html"), VIEWER_STUB_HTML, "utf8");
	for (const name of ["JISCRIBE_MCP_VIEWER_ROOT", "JISCRIBE_MCP_NO_OPEN"]) {
		previousEnv[name] = process.env[name];
	}
	process.env.JISCRIBE_MCP_VIEWER_ROOT = viewerRoot;
	// A visible window is launched by open_canvas in some tests, so the escape
	// hatch that launches none has to be out of the way
	delete process.env.JISCRIBE_MCP_NO_OPEN;
});

beforeEach(async () => {
	imageDir = await mkdtemp(join(tmpdir(), "jiscribe-mcp-images-"));
	canvasDir = await mkdtemp(join(tmpdir(), "jiscribe-mcp-canvas-"));
	drawer = {
		mode: "draw",
		answerText: "",
		connectDelayMs: 0,
		launchFailure: null,
		onDraw: null,
	};
	windows = [];
	launchViewer = vi.fn((url: string, browserOptions: BrowserOpenOptions) => {
		const isDrawer = isDrawerViewerSearch(new URL(url).search);
		if (isDrawer && drawer.launchFailure !== null) {
			browserOptions.onFailure?.(drawer.launchFailure);
			return;
		}
		if (isDrawer) {
			void connectWindow(url, "drawer", drawer.connectDelayMs);
			return;
		}
		const kind = browserOptions.mode === "headless" ? "headless" : "visible";
		void connectWindow(url, kind, 0);
	});
	runtime = createJiscribeMcpRuntime({ launchViewer });
	client = await connectMcpTestClient({ runtime });
});

afterEach(async () => {
	vi.useRealTimers();
	await client.close();
	await runtime.close();
	for (const window of windows) {
		window.socket.close();
	}
	await rm(imageDir, { recursive: true, force: true });
	await rm(canvasDir, { recursive: true, force: true });
});

afterAll(async () => {
	for (const [name, value] of Object.entries(previousEnv)) {
		if (value === undefined) {
			delete process.env[name];
		} else {
			process.env[name] = value;
		}
	}
	await rm(viewerRoot, { recursive: true, force: true });
});

/** Opens a canvas file in canvasDir in a visible window and waits for it */
const openVisibleViewer = async (): Promise<string> => {
	const canvasPath = join(canvasDir, "shown.jis.json");
	const opened = await client.callTool("open_canvas", { path: canvasPath });
	expect(opened.text).not.toContain("error:");
	await expect.poll(() => windowsOf("visible").length).toBe(1);
	await expect
		.poll(() =>
			windowsOf("visible")[0].frames.some(({ type }) => type === "openCanvas"),
		)
		.toBe(true);
	return canvasPath;
};

describe("a document tool on a .jis.png / .jis.svg", () => {
	it.each(["png", "svg"] as const)(
		"replaces a .jis.%s with the drawer's drawing carrying the edited document",
		async (format) => {
			const imagePath = await writeImage(
				`fig.jis.${format}`,
				format,
				startDoc(),
			);
			const before = await readFile(imagePath);

			const added = await client.callTool("add_objects", {
				path: imagePath,
				objects: [{ type: "rect", x: 300, y: 40, text: "added" }],
			});

			expect(added.text).not.toContain("error:");
			expect(added.text).not.toContain("placeholder");
			const after = await readFile(imagePath);
			expect(after.equals(before)).toBe(false);
			const written = await readEmbeddedDoc(imagePath, format);
			expect(JSON.stringify(written)).toContain('"added"');
			// The document as edited, not as drawn: the white the drawing is laid
			// on is not written into it
			expect(written.background).toBeUndefined();
			if (format === "png") {
				expect(readPngTextChunk(after, DRAWN_BY_KEYWORD)).toBe("fake-drawer");
			}
			// What was drawn is the edited document, laid on white, fitted with the
			// render margin
			const [drawn] = drawRequests(windowsOf("drawer")[0]);
			const drawnDoc = JSON.parse(drawn.docText) as CanvasDoc;
			expect(JSON.stringify(drawnDoc.root)).toContain('"added"');
			expect(drawnDoc.background).toBe("#ffffff");
			expect(drawn.margin).toBe(40);
			expect(drawn.transparentBackground).toBe(false);
			expect(drawn.format === "png" ? drawn.scale : 1).toBe(1);
		},
	);

	it("starts a host with nothing on display and puts up the drawer alone", async () => {
		const imagePath = await writeImage("fig.jis.png", "png", startDoc());

		await client.callTool("add_objects", {
			path: imagePath,
			objects: [{ type: "rect", x: 300, y: 40 }],
		});

		expect(launchViewer).toHaveBeenCalledTimes(1);
		const [launchUrl, launchOptions] = launchViewer.mock.calls[0];
		expect(new URL(launchUrl).search).toBe("?headless=1&drawer=1");
		expect(launchOptions.mode).toBe("headless");
		const host = runtime.getHost();
		expect(host?.getOpenPath()).toBeNull();
		expect(host?.hasVisibleViewer()).toBe(false);
		expect(host?.hasHeadlessViewer()).toBe(false);
		// The drawer is sent no file and nothing but the draw
		const [drawerWindow] = windowsOf("drawer");
		expect(drawerWindow.frames.map(({ type }) => type)).toEqual([
			"handleOpRequest",
		]);
		const [request] = drawerWindow.frames;
		expect(
			request.type === "handleOpRequest" ? request.expectedRevision : null,
		).toBeUndefined();
	});

	it("writes nothing and starts no host for a tool that only reads", async () => {
		const imagePath = await writeImage("fig.jis.png", "png", startDoc());
		const before = await readFile(imagePath);

		const listed = await client.callTool("list_objects", { path: imagePath });

		expect(listed.text).toContain('"box"');
		expect((await readFile(imagePath)).equals(before)).toBe(true);
		expect(runtime.getHost()).toBeNull();
		expect(launchViewer).not.toHaveBeenCalled();
	});

	it("fails with the launch's reason when no browser can be started, leaving the image and no host", async () => {
		drawer.launchFailure = "no Chromium was found on this machine";
		const imagePath = await writeImage("fig.jis.png", "png", startDoc());
		const before = await readFile(imagePath);

		const added = await client.callTool("add_objects", {
			path: imagePath,
			objects: [{ type: "rect", x: 300, y: 40 }],
		});

		expect(added.text).toMatch(
			/^error: .*no Chromium was found on this machine/,
		);
		expect((await readFile(imagePath)).equals(before)).toBe(true);
		expect(runtime.getHost()).toBeNull();
	});

	it("refuses a drawing that does not carry the document, leaving the image", async () => {
		drawer.mode = "sourceless";
		const imagePath = await writeImage("fig.jis.svg", "svg", startDoc());
		const before = await readFile(imagePath);

		const added = await client.callTool("add_objects", {
			path: imagePath,
			objects: [{ type: "rect", x: 300, y: 40 }],
		});

		expect(added.text).toMatch(
			/^error: failed to draw the image: .*no jiscribe:source element/,
		);
		expect((await readFile(imagePath)).equals(before)).toBe(true);
	});

	it("fails, leaving the image, when the host closes while the drawer draws", async () => {
		drawer.mode = "hold";
		const imagePath = await writeImage("fig.jis.png", "png", startDoc());
		const before = await readFile(imagePath);

		const adding = client.callTool("add_objects", {
			path: imagePath,
			objects: [{ type: "rect", x: 300, y: 40 }],
		});
		await expect
			.poll(
				() =>
					windowsOf("drawer").flatMap((window) => drawRequests(window)).length,
			)
			.toBe(1);
		const closed = await client.callTool("close_canvas", {});
		const added = await adding;

		// A host with nothing on display and only a drawer is closed as any other,
		// and the drawer is not a viewer window it counts
		expect(closed.text).toBe(
			"no viewer window was open; stopped the local server",
		);
		expect(added.text).toMatch(/^error: failed to draw the image: /);
		expect((await readFile(imagePath)).equals(before)).toBe(true);
		expect(runtime.getHost()).toBeNull();
	});

	it("adds the placeholder sentence to the reply, and still writes the image", async () => {
		drawer.answerText =
			"1 image shape(s) were drawn into the image as placeholders";
		const imagePath = await writeImage("fig.jis.png", "png", startDoc());

		const added = await client.callTool("add_objects", {
			path: imagePath,
			objects: [{ type: "rect", x: 300, y: 40, text: "added" }],
		});
		const ellipses = await client.callTool("add_ellipses", {
			path: imagePath,
			entries: [{ cx: 500, cy: 100 }],
		});

		expect(added.text).not.toContain("error:");
		expect(added.text).toContain("drawn into the image as placeholders");
		expect(ellipses.text).toMatch(/^added 1 ellipse\(s\): /);
		expect(ellipses.text).toContain("drawn into the image as placeholders");
		expect(JSON.stringify(await readEmbeddedDoc(imagePath, "png"))).toContain(
			'"ellipse"',
		);
	});

	it("lands every one of a batch of adds sent in parallel", async () => {
		const imagePath = await writeImage("fig.jis.png", "png", startDoc());

		const replies = await Promise.all(
			[0, 1, 2, 3, 4].map((index) =>
				client.callTool("add_objects", {
					path: imagePath,
					objects: [{ type: "rect", x: 300 + index * 200, y: 40 }],
				}),
			),
		);

		expect(replies.every(({ text }) => !text.includes("error:"))).toBe(true);
		expect((await readEmbeddedDoc(imagePath, "png")).root).toHaveLength(6);
		expect(launchViewer).toHaveBeenCalledTimes(1);
	});

	it("undoes its own write, redrawing the image, and reads its changes", async () => {
		const imagePath = await writeImage("fig.jis.png", "png", startDoc());
		await client.callTool("add_objects", {
			path: imagePath,
			objects: [{ type: "rect", x: 300, y: 40 }],
		});

		const changes = await client.callTool("get_changes", { path: imagePath });
		const undone = await client.callTool("undo", { path: imagePath });

		expect(JSON.parse(changes.text)).toMatchObject({ ownWrites: 1 });
		expect(undone.text).toBe("undid your last change");
		expect((await readEmbeddedDoc(imagePath, "png")).root).toEqual(
			startDoc().root,
		);
		expect(drawRequests(windowsOf("drawer")[0])).toHaveLength(2);
	});

	it("diagnoses the document an image carries, reading image files beside the image", async () => {
		const imagePath = await writeImage(
			"fig.jis.png",
			"png",
			toCanvasDoc([
				{
					id: "logo",
					type: "image",
					x: 0,
					y: 0,
					width: 40,
					height: 40,
					src: "missing.png",
				},
			]),
		);

		const diagnosed = await client.callTool("diagnose_canvas", {
			path: imagePath,
		});

		expect(diagnosed.text).toContain("missing.png");
		expect(runtime.getHost()).toBeNull();
	});

	it("names no open_canvas for an image that is not there", async () => {
		const listed = await client.callTool("list_objects", {
			path: join(imageDir, "absent.jis.png"),
		});

		expect(listed.text).toMatch(/^error: .*does not exist/);
		expect(listed.text).not.toContain("open_canvas");
	});

	it("draws while the file on display cannot be read, the draw not being held to it", async () => {
		const canvasPath = await openVisibleViewer();
		await rm(canvasPath);
		const imagePath = await writeImage("fig.jis.png", "png", startDoc());

		const added = await client.callTool("add_objects", {
			path: imagePath,
			objects: [{ type: "rect", x: 300, y: 40, text: "added" }],
		});

		expect(added.text).not.toContain("error:");
		expect(JSON.stringify(await readEmbeddedDoc(imagePath, "png"))).toContain(
			'"added"',
		);
	});

	it("reads the document's image files out of the image's own directory only while the draw is in the air", async () => {
		await writeFile(join(imageDir, "logo.png"), "logo-bytes", "utf8");
		const imagePath = await writeImage("fig.jis.png", "png", startDoc());
		let readDuringDraw: { status: number; body: string } | null = null;
		let grantUrl = "";
		drawer.onDraw = async (op, origin) => {
			grantUrl = `${origin}/api/file?path=logo.png&draw=${op.imageGrant}`;
			readDuringDraw = await fetchFromHost(grantUrl);
		};

		await client.callTool("add_objects", {
			path: imagePath,
			objects: [{ type: "rect", x: 300, y: 40 }],
		});

		expect(readDuringDraw).toEqual({ status: 200, body: "logo-bytes" });
		expect((await fetchFromHost(grantUrl)).status).toBe(404);
	});

	it.skipIf(process.platform === "win32")(
		"reads image files relative to where a linked image leads",
		async () => {
			const linkDir = await mkdtemp(join(tmpdir(), "jiscribe-mcp-links-"));
			try {
				const imagePath = await writeImage("fig.jis.png", "png", startDoc());
				const linkPath = join(linkDir, "linked.jis.png");
				await symlink(imagePath, linkPath);
				const grantedDirs: string[] = [];
				drawer.onDraw = async (op, origin) => {
					await writeFile(join(imageDir, "probe.png"), "here", "utf8");
					const read = await fetchFromHost(
						`${origin}/api/file?path=probe.png&draw=${op.imageGrant}`,
					);
					grantedDirs.push(read.body);
				};

				await client.callTool("add_objects", {
					path: linkPath,
					objects: [{ type: "rect", x: 300, y: 40 }],
				});

				expect(grantedDirs).toEqual(["here"]);
			} finally {
				await rm(linkDir, { recursive: true, force: true });
			}
		},
	);
});

describe("the drawer beside a viewer", () => {
	it("is launched and waited for itself, asked alone to draw, and never answers for the viewer", async () => {
		await openVisibleViewer();
		// Slow enough that a wait settled by the viewer already connected would
		// ask the host to draw before any drawer is there
		drawer.connectDelayMs = 300;
		const imagePath = await writeImage("fig.jis.png", "png", startDoc());

		const added = await client.callTool("add_objects", {
			path: imagePath,
			objects: [{ type: "rect", x: 300, y: 40, text: "added" }],
		});
		const status = await client.callTool("get_interaction_status", {});

		expect(added.text).not.toContain("error:");
		const [viewer] = windowsOf("visible");
		const [drawerWindow] = windowsOf("drawer");
		expect(drawRequests(drawerWindow)).toHaveLength(1);
		expect(drawRequests(viewer)).toHaveLength(0);
		expect(status.text).toBe("answered by the viewer");
		// Nothing but the draw reached the drawer: no file, no screen tool
		expect(drawerWindow.frames.map(({ type }) => type)).toEqual([
			"handleOpRequest",
		]);
		// The file on display is the viewer's own still
		expect(runtime.getHost()?.getOpenPath()).toBe("shown.jis.json");
	});

	it("is not counted by close_canvas", async () => {
		await openVisibleViewer();
		const imagePath = await writeImage("fig.jis.png", "png", startDoc());
		await client.callTool("add_objects", {
			path: imagePath,
			objects: [{ type: "rect", x: 300, y: 40 }],
		});

		const closed = await client.callTool("close_canvas", {});

		expect(closed.text).toBe(
			"closed 1 viewer window(s) and stopped the local server",
		);
		await expect
			.poll(() => windowsOf("drawer")[0].socket.readyState)
			.toBe(WebSocket.CLOSED);
	});

	it("leaves open_canvas headless to put up a viewer of its own", async () => {
		const imagePath = await writeImage("fig.jis.png", "png", startDoc());
		await client.callTool("add_objects", {
			path: imagePath,
			objects: [{ type: "rect", x: 300, y: 40 }],
		});

		const opened = await client.callTool("open_canvas", {
			path: join(imageDir, "shown.jis.json"),
			headless: true,
		});

		expect(opened.text).toContain(
			"a headless viewer (nothing is on the user's screen)",
		);
		expect(windowsOf("headless")).toHaveLength(1);
	});
});

describe("a host with nothing on display", () => {
	it("is answered by the screen tools and export_image as no host is", async () => {
		const imagePath = await writeImage("fig.jis.png", "png", startDoc());
		await client.callTool("add_objects", {
			path: imagePath,
			objects: [{ type: "rect", x: 300, y: 40 }],
		});
		expect(runtime.getHost()).not.toBeNull();

		const viewed = await client.callTool("get_view", {});
		const exported = await client.callTool("export_image", {
			output: join(imageDir, "out.png"),
		});

		expect(viewed.text).toBe(
			"error: no canvas is open, so there is nothing on screen to capture, move, select, or measure; call open_canvas first",
		);
		expect(exported.text).toBe(
			"error: no canvas is open, so there is nothing on screen to export; call open_canvas first (headless: true opens no window)",
		);
	});
});

describe("open_canvas on an image", () => {
	it("refuses it with a message of its own, starting no host", async () => {
		const imagePath = await writeImage("fig.jis.png", "png", startDoc());

		const opened = await client.callTool("open_canvas", { path: imagePath });

		expect(opened.text).toMatch(
			/^error: open_canvas does not show a \.jis\.png \/ \.jis\.svg yet/,
		);
		expect(runtime.getHost()).toBeNull();
	});
});

describe("the drawer's idle close", () => {
	/** Fake timers that still advance with the clock, so the sockets keep working */
	const useAdvancingFakeTimers = (): void => {
		vi.useFakeTimers({
			shouldAdvanceTime: true,
			toFake: ["setTimeout", "clearTimeout", "Date"],
		});
	};

	it("closes the drawer, and the host it was started on when that shows nothing", async () => {
		useAdvancingFakeTimers();
		const imagePath = await writeImage("fig.jis.png", "png", startDoc());
		await client.callTool("add_objects", {
			path: imagePath,
			objects: [{ type: "rect", x: 300, y: 40 }],
		});
		const [drawerWindow] = windowsOf("drawer");

		await vi.advanceTimersByTimeAsync(DRAWER_IDLE_MS - 1_000);
		expect(drawerWindow.socket.readyState).toBe(WebSocket.OPEN);
		await vi.advanceTimersByTimeAsync(2_000);

		await expect
			.poll(() => drawerWindow.socket.readyState)
			.toBe(WebSocket.CLOSED);
		await expect.poll(() => runtime.getHost()).toBeNull();
	});

	it("closes the drawer alone when a viewer shows a file", async () => {
		useAdvancingFakeTimers();
		await openVisibleViewer();
		const imagePath = await writeImage("fig.jis.png", "png", startDoc());
		await client.callTool("add_objects", {
			path: imagePath,
			objects: [{ type: "rect", x: 300, y: 40 }],
		});
		const [drawerWindow] = windowsOf("drawer");

		await vi.advanceTimersByTimeAsync(DRAWER_IDLE_MS + 1_000);

		await expect
			.poll(() => drawerWindow.socket.readyState)
			.toBe(WebSocket.CLOSED);
		expect(runtime.getHost()?.getOpenPath()).toBe("shown.jis.json");
	});

	it("leaves alone a host started after the one it was armed for", async () => {
		useAdvancingFakeTimers();
		const imagePath = await writeImage("fig.jis.png", "png", startDoc());
		await client.callTool("add_objects", {
			path: imagePath,
			objects: [{ type: "rect", x: 300, y: 40 }],
		});
		await client.callTool("close_canvas", {});
		await openVisibleViewer();
		const openedHost = runtime.getHost();

		await vi.advanceTimersByTimeAsync(DRAWER_IDLE_MS + 1_000);

		expect(openedHost).not.toBeNull();
		expect(runtime.getHost()).toBe(openedHost);
	});

	it("leaves a draw alone whose drawer launch was under way when the close fell due", async () => {
		useAdvancingFakeTimers();
		const imagePath = await writeImage("fig.jis.png", "png", startDoc());
		await client.callTool("add_objects", {
			path: imagePath,
			objects: [{ type: "rect", x: 300, y: 40 }],
		});
		// The drawer went on its own, so the next draw launches one under the host
		// lock and waits for it there
		windowsOf("drawer")[0].socket.close();
		await expect
			.poll(() => windowsOf("drawer")[0].socket.readyState)
			.toBe(WebSocket.CLOSED);
		drawer.connectDelayMs = 3_000;
		await vi.advanceTimersByTimeAsync(DRAWER_IDLE_MS - 1_000);

		const adding = client.callTool("add_objects", {
			path: imagePath,
			objects: [{ type: "rect", x: 500, y: 40, text: "late" }],
		});
		await expect.poll(() => launchViewer.mock.calls.length).toBe(2);
		// The close falls due while the launch holds the host lock, and waits
		// behind it
		await vi.advanceTimersByTimeAsync(2_000);
		await vi.advanceTimersByTimeAsync(2_000);
		const added = await adding;

		expect(added.text).not.toContain("error:");
		expect(JSON.stringify(await readEmbeddedDoc(imagePath, "png"))).toContain(
			'"late"',
		);
		expect(windowsOf("drawer")[1].socket.readyState).toBe(WebSocket.OPEN);
	});
});
