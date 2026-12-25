// The document tools on an image carrying its diagram (.jis.png / .jis.svg): the
// document is read out of the image, and a change has the host's drawer draw it
// afresh and replaces the image with the drawing and the document together. And
// open_canvas on one: the viewer is sent the document it carries, a missing one
// is drawn as an empty canvas first, and a person's save is drawn by the same
// drawer and written the same way, or not at all. And export_image to one: the
// file on display written as an image carrying it, drawn by the same drawer. And
// one carrying a page document, which has no drawing: read, never written or shown.
//
// No browser is opened: the runtime's launchViewer stands in for it and connects
// a ws client where each window would have connected. The drawer's stand-in
// answers a drawDoc with a blank image of the format carrying the document it
// was sent and a marker of its own, so what is written can be told to be its
// drawing.

import {
	mkdir,
	mkdtemp,
	readFile,
	rm,
	symlink,
	writeFile,
} from "node:fs/promises";
import http from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";

import type { CanvasDoc } from "@jiscribe/doc";
import { insertPngTextChunk, readPngTextChunk } from "@jiscribe/doc";
import {
	embedCanvasImageSource,
	embedCanvasImageSourceText,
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
	onTestFinished,
	vi,
	type Mock,
} from "vitest";
import WebSocket from "ws";

import { readSessionToken } from "./hostSession";
import { connectMcpTestClient, type McpTestClient } from "./mcpTestClient";
import { VIEWER_STUB_HTML } from "./viewerStubHtml";
import { startCanvasHost } from "../host/canvasHost";
import type { BrowserOpenOptions } from "../host/openBrowser";
import { PAGE_IMAGE_DISPLAY_REFUSAL } from "../host/pageImageDisplayRefusal";
import { createPathLock } from "../pathLock";
import { DRAWER_IDLE_MS } from "../runtime";
import { createJiscribeMcpRuntime, type JiscribeMcpRuntime } from "../server";
import {
	isDrawerViewerSearch,
	type CanvasHostServerMessage,
	type DrawDocOp,
} from "../shared/canvasHostProtocol";
import {
	IMAGE_NOT_WRITTEN_STATUS,
	NOT_ON_DISPLAY_STATUS,
	REVISION_HEADER,
	REVISION_MISMATCH_STATUS,
	SESSION_TOKEN_HEADER,
} from "../shared/fileApiRoute";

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
	/** How long the drawer takes to go once asked to close (milliseconds) */
	closeDelayMs: number;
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
/**
 * Run when a viewer (not the drawer) is asked to close, before its socket goes:
 * where a test has it write a person's edits out on its way, as the page does
 */
let beforeViewerCloses: ((origin: string) => Promise<void>) | null;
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
			void (async () => {
				if (kind === "drawer" && drawer.closeDelayMs > 0) {
					await new Promise((resolve) =>
						setTimeout(resolve, drawer.closeDelayMs),
					);
				} else if (kind !== "drawer") {
					await beforeViewerCloses?.(parsedUrl.origin);
				}
				socket.close();
			})();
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
		closeDelayMs: 0,
	};
	beforeViewerCloses = null;
	windows = [];
	launchViewer = vi.fn((url: string, browserOptions: BrowserOpenOptions) => {
		const isDrawer = isDrawerViewerSearch(new URL(url).search);
		if (isDrawer && drawer.launchFailure !== null) {
			browserOptions.onFailure?.(drawer.launchFailure);
			return;
		}
		// A window whose host is closed before it connects, as a test's end
		// closes it, is nothing to report
		const ignoreConnectFailure = (): void => {};
		if (isDrawer) {
			connectWindow(url, "drawer", drawer.connectDelayMs).catch(
				ignoreConnectFailure,
			);
			return;
		}
		const kind = browserOptions.mode === "headless" ? "headless" : "visible";
		connectWindow(url, kind, 0).catch(ignoreConnectFailure);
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

	it("undoes a fix to a shape past the coordinate bound, putting it back past it", async () => {
		const farDoc = toCanvasDoc([
			{ id: "far", type: "rect", x: 2000000, y: 40, width: 160, height: 80 },
		]);
		const imagePath = await writeImage("fig.jis.png", "png", farDoc);
		const fixed = await client.callTool("set_positions", {
			path: imagePath,
			entries: [{ id: "far", x: 40 }],
		});

		const undone = await client.callTool("undo", { path: imagePath });

		expect(fixed.text).not.toContain("error:");
		expect(undone.text).toBe("undid your last change");
		expect((await readEmbeddedDoc(imagePath, "png")).root).toEqual(farDoc.root);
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

	it("says open_canvas creates an image that is not there, as for a .jis", async () => {
		const imagePath = join(imageDir, "absent.jis.png");

		const listed = await client.callTool("list_objects", { path: imagePath });

		expect(listed.text).toBe(
			`error: ${imagePath} does not exist yet; open_canvas creates it as an empty canvas (headless: true opens no window), then call this again`,
		);
		await expect(readFile(imagePath)).rejects.toThrow();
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

/** A document as the viewer serializes it for a save: tab indented, one line break after */
const serializeAsViewer = (doc: CanvasDoc): string =>
	`${JSON.stringify(doc, null, "\t")}\n`;

/** The text the host mirrors an image carrying `doc` as, embedded compactly */
const mirroredText = (doc: CanvasDoc): string => `${JSON.stringify(doc)}\n`;

/** The newest frame a window was sent that carries a document and its revision */
const latestDocFrame = (
	window: FakeWindow,
): Extract<CanvasHostServerMessage, { revision: string }> | null => {
	for (const frame of [...window.frames].reverse()) {
		if (frame.type === "openCanvas" || frame.type === "docChanged") {
			return frame;
		}
	}
	return null;
};

/** The frames of one type a window was sent, in order */
const framesOf = <Type extends CanvasHostServerMessage["type"]>(
	window: FakeWindow,
	type: Type,
): Extract<CanvasHostServerMessage, { type: Type }>[] =>
	window.frames.filter(
		(frame): frame is Extract<CanvasHostServerMessage, { type: Type }> =>
			frame.type === type,
	);

/** What a person's save came back as */
type SaveOutcome = { status: number; body: Record<string, unknown> };

/**
 * Writes back the way the viewer's own save does, over a connection of its own
 * (see readSession for why not fetch).
 *
 * @param origin The host's URL
 * @param relPath The file on display, relative to the host's directory
 * @param text The document text the window sends
 * @param revision The revision the write names
 */
const saveAsViewer = async (
	origin: string,
	relPath: string,
	text: string,
	revision: string,
): Promise<SaveOutcome> => {
	const token = await readSessionToken(origin);
	return await new Promise((resolve, reject) => {
		const request = http.request(
			`${origin}/api/file?path=${encodeURIComponent(relPath)}`,
			{
				method: "PUT",
				agent: false,
				headers: {
					[SESSION_TOKEN_HEADER]: token,
					[REVISION_HEADER]: revision,
				},
			},
			(response) => {
				let body = "";
				response.setEncoding("utf8");
				response.on("data", (chunk: string) => {
					body += chunk;
				});
				response.on("end", () => {
					resolve({
						status: response.statusCode ?? 0,
						body: JSON.parse(body) as Record<string, unknown>,
					});
				});
			},
		);
		request.on("error", reject);
		request.end(text);
	});
};

/** The document a person's save in these tests leaves: the box moved */
const movedDoc = (): CanvasDoc =>
	toCanvasDoc([
		{ id: "box", type: "rect", x: 140, y: 60, width: 160, height: 80 },
	]);

/**
 * Opens an image in imageDir in a visible window and waits for the window to be
 * sent it.
 *
 * @returns The image's path, the window, and the host's URL
 */
const openImageInViewer = async (
	format: CanvasImageFormat = "png",
): Promise<{ imagePath: string; viewer: FakeWindow; origin: string }> => {
	const imagePath = await writeImage(`fig.jis.${format}`, format, startDoc());
	const opened = await client.callTool("open_canvas", { path: imagePath });
	const origin = runtime.getHost()?.url ?? "";
	expect(opened.text).toBe(`opened fig.jis.${format} — viewer: ${origin}`);
	await expect.poll(() => windowsOf("visible").length).toBe(1);
	const [viewer] = windowsOf("visible");
	await expect.poll(() => latestDocFrame(viewer)).not.toBeNull();
	return { imagePath, viewer, origin };
};

/** A promise and the function that settles it, for holding a stand-in up */
const createGate = (): { opened: Promise<void>; open: () => void } => {
	let open = (): void => {};
	const opened = new Promise<void>((resolve) => {
		open = resolve;
	});
	return { opened, open };
};

/** Holds back the visible windows an open puts up, for the rest of the test */
const putUpNoVisibleWindow = (): void => {
	process.env.JISCRIBE_MCP_NO_OPEN = "1";
	onTestFinished(() => {
		delete process.env.JISCRIBE_MCP_NO_OPEN;
	});
};

/** How long the watch (300 ms polls) is left to speak before its silence is taken */
const WATCH_SETTLE_MS = 900;

describe("open_canvas on an image", () => {
	it.each(["png", "svg"] as const)(
		"shows a .jis.%s as the document it carries, and puts the drawer up without waiting for it",
		async (format) => {
			drawer.connectDelayMs = 1_500;
			const startedAtMs = Date.now();

			const { viewer } = await openImageInViewer(format);

			expect(Date.now() - startedAtMs).toBeLessThan(1_000);
			expect(framesOf(viewer, "openCanvas")).toEqual([
				{
					type: "openCanvas",
					relPath: `fig.jis.${format}`,
					docText: mirroredText(startDoc()),
					revision: expect.stringMatching(/^[0-9a-f]{64}$/),
					viewOnly: false,
				},
			]);
			expect(
				launchViewer.mock.calls.some(([url]) =>
					isDrawerViewerSearch(new URL(url).search),
				),
			).toBe(true);
			await expect
				.poll(() => windowsOf("drawer").length, { timeout: 5_000 })
				.toBe(1);
		},
	);

	it.each(["png", "svg"] as const)(
		"creates a missing .jis.%s as the drawer's drawing of an empty canvas, and opens it",
		async (format) => {
			const imagePath = join(imageDir, `new.jis.${format}`);

			const opened = await client.callTool("open_canvas", { path: imagePath });

			const origin = runtime.getHost()?.url ?? "";
			expect(opened.text).toBe(
				`created and opened new.jis.${format} — viewer: ${origin}`,
			);
			expect(await readEmbeddedDoc(imagePath, format)).toEqual({
				version: 1,
				root: [],
			});
			if (format === "png") {
				expect(
					readPngTextChunk(await readFile(imagePath), DRAWN_BY_KEYWORD),
				).toBe("fake-drawer");
			}
			expect(runtime.getHost()?.getOpenPath()).toBe(`new.jis.${format}`);
			await expect.poll(() => windowsOf("visible").length).toBe(1);
			await expect
				.poll(() => framesOf(windowsOf("visible")[0], "openCanvas"))
				.toEqual([
					expect.objectContaining({
						docText: mirroredText({ version: 1, root: [] }),
					}),
				]);
			// The document tools take it from there
			const added = await client.callTool("add_objects", {
				path: imagePath,
				objects: [{ type: "rect", x: 40, y: 40, text: "added" }],
			});
			expect(added.text).not.toContain("error:");
			expect(
				JSON.stringify(await readEmbeddedDoc(imagePath, format)),
			).toContain('"added"');
		},
	);

	it("creates the directory a missing image sits in, as for a .jis", async () => {
		const imagePath = join(imageDir, "nested", "deeper", "new.jis.png");

		const opened = await client.callTool("open_canvas", {
			path: imagePath,
			headless: true,
		});

		expect(opened.text).toMatch(/^created and opened new\.jis\.png in /);
		expect((await readEmbeddedDoc(imagePath, "png")).root).toEqual([]);
		expect(runtime.getHost()?.workspaceRoot).toBe(
			join(imageDir, "nested", "deeper"),
		);
	});

	it("creates nothing, fails with the reason and leaves no host, when the empty canvas cannot be drawn", async () => {
		drawer.launchFailure = "no Chromium was found on this machine";
		const imagePath = join(imageDir, "new.jis.png");

		const opened = await client.callTool("open_canvas", { path: imagePath });

		expect(opened.text).toMatch(
			/^error: failed to draw the image: .*no Chromium was found on this machine/,
		);
		await expect(readFile(imagePath)).rejects.toThrow();
		expect(runtime.getHost()).toBeNull();
		expect(windowsOf("visible")).toEqual([]);
	});

	it("opens an image put there while the empty canvas was drawn, leaving it as it is", async () => {
		const imagePath = join(imageDir, "new.jis.png");
		drawer.onDraw = async () => {
			await writeImage("new.jis.png", "png", startDoc());
		};

		const opened = await client.callTool("open_canvas", { path: imagePath });

		expect(opened.text).toMatch(/^opened new\.jis\.png — viewer: /);
		expect(await readEmbeddedDoc(imagePath, "png")).toEqual(startDoc());
	});

	it("refuses an image carrying no document, or one that is not valid, starting no host", async () => {
		const blankPath = join(imageDir, "blank.jis.png");
		await writeFile(blankPath, BLANK_PNG);
		const invalidPath = join(imageDir, "invalid.jis.svg");
		await writeFile(
			invalidPath,
			embedCanvasImageSourceText(BLANK_SVG, "svg", '{"version":1}'),
		);

		const blank = await client.callTool("open_canvas", { path: blankPath });
		const invalid = await client.callTool("open_canvas", {
			path: invalidPath,
		});

		expect(blank.text).toMatch(/^error: no jiscribe document is embedded/);
		expect(invalid.text).toMatch(
			/^error: the document embedded in the image is not a valid CanvasDoc/,
		);
		expect(runtime.getHost()).toBeNull();
		expect(launchViewer).not.toHaveBeenCalled();
	});

	it("opens even when the drawer cannot be put up, nothing left unhandled", async () => {
		drawer.launchFailure = "no Chromium was found on this machine";
		const imagePath = await writeImage("fig.jis.png", "png", startDoc());

		const opened = await client.callTool("open_canvas", { path: imagePath });

		expect(opened.text).toMatch(/^opened fig\.jis\.png — viewer: /);
		expect(runtime.getHost()?.getOpenPath()).toBe("fig.jis.png");
		await expect
			.poll(() => windowsOf("visible")[0]?.socket.readyState)
			.toBe(WebSocket.OPEN);
	});

	it("opens even when launching the drawer throws", async () => {
		const launchVisible = launchViewer.getMockImplementation();
		launchViewer.mockImplementation((url, browserOptions) => {
			if (isDrawerViewerSearch(new URL(url).search)) {
				throw new Error("the launcher broke");
			}
			launchVisible?.(url, browserOptions);
		});
		const imagePath = await writeImage("fig.jis.png", "png", startDoc());

		const opened = await client.callTool("open_canvas", { path: imagePath });
		// Leaves the rejection time to surface as unhandled, if it were
		await new Promise((resolve) => setTimeout(resolve, 50));

		expect(opened.text).toMatch(/^opened fig\.jis\.png — viewer: /);
		await expect
			.poll(() => windowsOf("visible")[0]?.socket.readyState)
			.toBe(WebSocket.OPEN);
	});

	it("does not wait on a document tool's write to the same image, nor hold it up", async () => {
		const imagePath = await writeImage("fig.jis.png", "png", startDoc());
		// A host is running already, so the write asks for the host lock as soon as
		// it has drawn its file's lock, while the open has gone ahead of it
		await openVisibleViewer();

		const [added, opened] = await Promise.all([
			client.callTool("add_objects", {
				path: imagePath,
				objects: [{ type: "rect", x: 300, y: 40, text: "added" }],
			}),
			client.callTool("open_canvas", { path: imagePath }),
		]);

		expect(added.text).not.toContain("error:");
		expect(opened.text).toMatch(/^opened fig\.jis\.png — viewer: /);
		expect(JSON.stringify(await readEmbeddedDoc(imagePath, "png"))).toContain(
			'"added"',
		);
	});

	it("is not overtaken by a close_canvas sent while it waits on the image's lock", async () => {
		// No window is put up, so the close has none to wait for
		putUpNoVisibleWindow();
		const imagePath = await writeImage("fig.jis.png", "png", startDoc());
		const drawHeld = createGate();
		drawer.onDraw = async () => {
			await drawHeld.opened;
		};
		const adding = client.callTool("add_objects", {
			path: imagePath,
			objects: [{ type: "rect", x: 300, y: 40 }],
		});
		await expect
			.poll(() => windowsOf("drawer").flatMap(drawRequests).length)
			.toBe(1);

		const opening = client.callTool("open_canvas", { path: imagePath });
		const closing = client.callTool("close_canvas", {});
		await new Promise((resolve) => setTimeout(resolve, 100));
		drawHeld.open();
		const [opened, closed] = await Promise.all([opening, closing]);
		await adding;

		expect(opened.text).toMatch(/^opened fig\.jis\.png — viewer: /);
		// The close came after the open, so it found the host the open showed the
		// image on, and folded it
		expect(closed.text).toBe(
			"no viewer window was open; stopped the local server",
		);
		expect(runtime.getHost()).toBeNull();
	});

	it.each(["open_canvas", "close_canvas"] as const)(
		"holds a screen tool sent after a %s queued behind another open, until it is done",
		async (laterCall) => {
			// A window put up by an open would be left connecting to a host closed
			putUpNoVisibleWindow();
			const imagePath = await writeImage("fig.jis.png", "png", startDoc());
			const otherPath = join(imageDir, "other.jis.json");
			const drawHeld = createGate();
			drawer.onDraw = async () => {
				await drawHeld.opened;
			};
			void client.callTool("add_objects", {
				path: imagePath,
				objects: [{ type: "rect", x: 300, y: 40 }],
			});
			await expect
				.poll(() => windowsOf("drawer").flatMap(drawRequests).length)
				.toBe(1);
			// The first open waits on the image's lock, the later call on the first
			const firstOpening = runtime.openCanvas(imagePath, { headless: false });
			let isLaterCallDone = false;
			const laterCalling = (
				laterCall === "open_canvas"
					? runtime.openCanvas(otherPath, { headless: false })
					: runtime.closeCanvas()
			).finally(() => {
				isLaterCallDone = true;
			});

			let wasLaterCallDoneFirst: boolean | null = null;
			const waiting = runtime.waitForEarlierCalls().then(() => {
				wasLaterCallDoneFirst = isLaterCallDone;
			});
			drawHeld.open();
			await Promise.all([firstOpening, laterCalling, waiting]);

			expect(wasLaterCallDoneFirst).toBe(true);
		},
	);
});

describe("a person's save of an image on display", () => {
	it.each(["png", "svg"] as const)(
		"draws the .jis.%s afresh with the text sent embedded, and the watch reads it back as known",
		async (format) => {
			const { imagePath, viewer, origin } = await openImageInViewer(format);
			const before = await readFile(imagePath);
			const savedText = serializeAsViewer(movedDoc());

			const saved = await saveAsViewer(
				origin,
				`fig.jis.${format}`,
				savedText,
				latestDocFrame(viewer)?.revision ?? "",
			);

			expect(saved).toEqual({
				status: 200,
				body: { ok: true, revision: expect.any(String) },
			});
			const after = await readFile(imagePath);
			expect(after.equals(before)).toBe(false);
			expect(readCanvasImageSource(after, format)).toBe(savedText.trim());
			if (format === "png") {
				expect(readPngTextChunk(after, DRAWN_BY_KEYWORD)).toBe("fake-drawer");
			}
			// Drawn from the document sent, laid on white
			const [drawn] = drawRequests(windowsOf("drawer")[0]);
			const drawnDoc = JSON.parse(drawn.docText) as CanvasDoc;
			expect(drawnDoc.root).toEqual(movedDoc().root);
			// The sender is told the text it sent, so it drops the echo, under the
			// revision its next write names
			expect(framesOf(viewer, "docChanged")).toEqual([
				{
					type: "docChanged",
					relPath: `fig.jis.${format}`,
					docText: savedText,
					revision: saved.body.revision,
					viewOnly: false,
				},
			]);
			await new Promise((resolve) => setTimeout(resolve, WATCH_SETTLE_MS));
			expect(framesOf(viewer, "docChanged")).toHaveLength(1);
			// The control: the watch still speaks for a change from outside
			await writeImage(`fig.jis.${format}`, format, startDoc());
			await expect.poll(() => framesOf(viewer, "docChanged").length).toBe(2);
			expect(latestDocFrame(viewer)?.docText).toBe(mirroredText(startDoc()));
		},
	);

	it("records the save as the person's in the change log", async () => {
		const { imagePath, viewer, origin } = await openImageInViewer();

		await saveAsViewer(
			origin,
			"fig.jis.png",
			serializeAsViewer(movedDoc()),
			latestDocFrame(viewer)?.revision ?? "",
		);
		const changes = await client.callTool("get_changes", { path: imagePath });

		const report = JSON.parse(changes.text) as {
			changes: { by: string }[];
		};
		expect(report.changes.map(({ by }) => by)).toEqual(["viewer"]);
	});

	it("is answered with the text read back and its revision when the text sent is not in the serialized form", async () => {
		const { imagePath, viewer, origin } = await openImageInViewer();
		const savedText = `  ${JSON.stringify(movedDoc())}`;

		const saved = await saveAsViewer(
			origin,
			"fig.jis.png",
			savedText,
			latestDocFrame(viewer)?.revision ?? "",
		);

		expect(saved.status).toBe(200);
		expect(readCanvasImageSource(await readFile(imagePath), "png")).toBe(
			savedText.trim(),
		);
		expect(latestDocFrame(viewer)).toEqual({
			type: "docChanged",
			relPath: "fig.jis.png",
			docText: mirroredText(movedDoc()),
			revision: saved.body.revision,
			viewOnly: false,
		});
		await new Promise((resolve) => setTimeout(resolve, WATCH_SETTLE_MS));
		expect(framesOf(viewer, "docChanged")).toHaveLength(1);
	});

	it("draws nothing for the text the image carries already, leaving it", async () => {
		const { imagePath, viewer, origin } = await openImageInViewer();
		const opened = latestDocFrame(viewer);
		const before = await readFile(imagePath);

		const saved = await saveAsViewer(
			origin,
			"fig.jis.png",
			opened?.docText ?? "",
			opened?.revision ?? "",
		);

		expect(saved).toEqual({
			status: 200,
			body: { ok: true, revision: opened?.revision },
		});
		expect((await readFile(imagePath)).equals(before)).toBe(true);
		expect(framesOf(viewer, "docChanged")).toHaveLength(0);
	});

	it("is refused over a revision the image no longer carries, leaving it", async () => {
		const { imagePath, viewer, origin } = await openImageInViewer();
		const openedRevision = latestDocFrame(viewer)?.revision ?? "";
		await writeImage("fig.jis.png", "png", movedDoc());
		const before = await readFile(imagePath);

		const saved = await saveAsViewer(
			origin,
			"fig.jis.png",
			serializeAsViewer(startDoc()),
			openedRevision,
		);

		expect(saved.status).toBe(REVISION_MISMATCH_STATUS);
		expect((await readFile(imagePath)).equals(before)).toBe(true);
		// The window is handed the document the image carries now
		await expect
			.poll(() => latestDocFrame(viewer)?.docText)
			.toBe(mirroredText(movedDoc()));
	});

	it("writes nothing, and says why without asking to be sent again, when no drawing can be had", async () => {
		const { imagePath, viewer, origin } = await openImageInViewer("svg");
		drawer.mode = "sourceless";
		const before = await readFile(imagePath);

		const saved = await saveAsViewer(
			origin,
			"fig.jis.svg",
			serializeAsViewer(movedDoc()),
			latestDocFrame(viewer)?.revision ?? "",
		);

		expect(saved.status).toBe(IMAGE_NOT_WRITTEN_STATUS);
		expect(saved.body.error).toMatch(
			/^the image could not be drawn, so nothing was written: .*no jiscribe:source element/,
		);
		expect((await readFile(imagePath)).equals(before)).toBe(true);
		expect(framesOf(viewer, "docChanged")).toHaveLength(0);
	});

	it("writes nothing over an image that carries no document for as long as the save waits", async () => {
		const { imagePath, viewer, origin } = await openImageInViewer();
		await writeFile(imagePath, BLANK_PNG);

		const saved = await saveAsViewer(
			origin,
			"fig.jis.png",
			serializeAsViewer(movedDoc()),
			latestDocFrame(viewer)?.revision ?? "",
		);

		expect(saved).toEqual({
			status: IMAGE_NOT_WRITTEN_STATUS,
			body: {
				error:
					"the image on disk carries no jiscribe document to check this write against, so nothing was written",
			},
		});
		expect((await readFile(imagePath)).equals(Buffer.from(BLANK_PNG))).toBe(
			true,
		);
	});

	it("writes over an image that holds its document again within the save's wait", async () => {
		const { imagePath, viewer, origin } = await openImageInViewer();
		const before = await readFile(imagePath);
		await writeFile(imagePath, BLANK_PNG);
		const savedText = serializeAsViewer(movedDoc());

		const saving = saveAsViewer(
			origin,
			"fig.jis.png",
			savedText,
			latestDocFrame(viewer)?.revision ?? "",
		);
		await new Promise((resolve) => setTimeout(resolve, 100));
		await writeFile(imagePath, before);
		const saved = await saving;

		expect(saved.status).toBe(200);
		expect(readCanvasImageSource(await readFile(imagePath), "png")).toBe(
			savedText.trim(),
		);
	});

	it("writes an image that went missing, drawing and document together", async () => {
		const { imagePath, viewer, origin } = await openImageInViewer();
		await rm(imagePath);
		const savedText = serializeAsViewer(movedDoc());

		const saved = await saveAsViewer(
			origin,
			"fig.jis.png",
			savedText,
			latestDocFrame(viewer)?.revision ?? "",
		);

		expect(saved.status).toBe(200);
		const after = await readFile(imagePath);
		expect(readCanvasImageSource(after, "png")).toBe(savedText.trim());
		expect(readPngTextChunk(after, DRAWN_BY_KEYWORD)).toBe("fake-drawer");
	});

	it("writes and records nothing when the file on display changes while it is drawn", async () => {
		const { imagePath, viewer, origin } = await openImageInViewer();
		const before = await readFile(imagePath);
		const drawHeld = createGate();
		drawer.onDraw = async () => {
			await drawHeld.opened;
		};
		await expect.poll(() => windowsOf("drawer").length).toBe(1);

		const saving = saveAsViewer(
			origin,
			"fig.jis.png",
			serializeAsViewer(movedDoc()),
			latestDocFrame(viewer)?.revision ?? "",
		);
		await expect
			.poll(() => drawRequests(windowsOf("drawer")[0]).length)
			.toBe(1);
		await client.callTool("open_canvas", {
			path: join(imageDir, "other.jis.json"),
		});
		drawHeld.open();
		const saved = await saving;
		const changes = await client.callTool("get_changes", { path: imagePath });

		expect(saved.status).toBe(NOT_ON_DISPLAY_STATUS);
		expect((await readFile(imagePath)).equals(before)).toBe(true);
		expect(framesOf(viewer, "docChanged")).toHaveLength(0);
		expect(
			(JSON.parse(changes.text) as { changes: unknown[] }).changes,
		).toEqual([]);
	});

	it("is drawn, when the window writes out its edits on shutdown (runtime.close), before the drawer goes", async () => {
		const { imagePath, viewer, origin } = await openImageInViewer();
		await expect.poll(() => windowsOf("drawer").length).toBe(1);
		const savedText = serializeAsViewer(movedDoc());
		let closingSave: SaveOutcome | null = null;
		beforeViewerCloses = async () => {
			closingSave = await saveAsViewer(
				origin,
				"fig.jis.png",
				savedText,
				latestDocFrame(viewer)?.revision ?? "",
			);
		};

		await runtime.close();

		expect(closingSave).toMatchObject({ status: 200 });
		expect(readCanvasImageSource(await readFile(imagePath), "png")).toBe(
			savedText.trim(),
		);
		// Drawn by the drawer put up for the image, not one launched again after it
		// went
		expect(windowsOf("drawer")).toHaveLength(1);
	});
});

describe("an image on display mirrored to the windows", () => {
	it("waits out an image caught without its document, and sends the one written after", async () => {
		const { imagePath, viewer } = await openImageInViewer();

		await writeFile(imagePath, BLANK_PNG);
		await new Promise((resolve) => setTimeout(resolve, 350));
		await writeImage("fig.jis.png", "png", movedDoc());

		await expect
			.poll(() => latestDocFrame(viewer)?.docText)
			.toBe(mirroredText(movedDoc()));
		expect(framesOf(viewer, "docError")).toEqual([]);
	});

	it("tells the windows once why an image that stays without its document shows nothing", async () => {
		const { imagePath, viewer } = await openImageInViewer();

		await writeFile(imagePath, BLANK_PNG);

		await expect.poll(() => framesOf(viewer, "docError").length).toBe(1);
		await new Promise((resolve) => setTimeout(resolve, WATCH_SETTLE_MS));
		expect(framesOf(viewer, "docError")).toEqual([
			{
				type: "docError",
				relPath: "fig.jis.png",
				message: "no jiscribe document can be taken out of fig.jis.png",
				viewOnly: false,
			},
		]);
	});

	it("is shown by openFile once the image holds its document again, or else said to show nothing", async () => {
		const blankPath = join(imageDir, "blank.jis.png");
		await writeFile(blankPath, BLANK_PNG);
		const laterPath = join(imageDir, "later.jis.png");
		await writeFile(laterPath, BLANK_PNG);
		const host = await startCanvasHost({
			workspaceRoot: imageDir,
			shouldOpenBrowser: false,
			withFileLock: createPathLock(),
		});
		try {
			await connectWindow(host.url, "visible", 0);
			const [viewer] = windowsOf("visible");

			const showingLater = host.openFile("later.jis.png");
			await new Promise((resolve) => setTimeout(resolve, 100));
			await writeImage("later.jis.png", "png", startDoc());
			await showingLater;
			await expect
				.poll(() => framesOf(viewer, "openCanvas"))
				.toEqual([
					expect.objectContaining({ docText: mirroredText(startDoc()) }),
				]);
			expect(framesOf(viewer, "docError")).toEqual([]);

			await host.openFile("blank.jis.png");
			expect(host.getOpenPath()).toBe("blank.jis.png");
			await expect.poll(() => framesOf(viewer, "docError").length).toBe(1);
			expect(framesOf(viewer, "docError")).toEqual([
				{
					type: "docError",
					relPath: "blank.jis.png",
					message: "no jiscribe document can be taken out of blank.jis.png",
					viewOnly: false,
				},
			]);
		} finally {
			await host.close();
		}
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

	it("leaves the drawer up while an image is on display, and closes it once a canvas file is shown instead", async () => {
		useAdvancingFakeTimers();
		await openImageInViewer();
		await expect.poll(() => windowsOf("drawer").length).toBe(1);
		const [drawerWindow] = windowsOf("drawer");

		await vi.advanceTimersByTimeAsync(DRAWER_IDLE_MS + 1_000);
		expect(drawerWindow.socket.readyState).toBe(WebSocket.OPEN);

		// Nothing has been drawn: the drawer was only put up for the image
		await client.callTool("open_canvas", {
			path: join(imageDir, "other.jis.json"),
		});
		await vi.advanceTimersByTimeAsync(DRAWER_IDLE_MS + 1_000);

		await expect
			.poll(() => drawerWindow.socket.readyState)
			.toBe(WebSocket.CLOSED);
		expect(runtime.getHost()?.getOpenPath()).toBe("other.jis.json");
	});

	it("leaves the drawer to a person's save it is still drawing", async () => {
		useAdvancingFakeTimers();
		const { viewer, origin } = await openImageInViewer();
		await expect.poll(() => windowsOf("drawer").length).toBe(1);
		const [drawerWindow] = windowsOf("drawer");
		// The save starts late enough that the close falls due while it draws,
		// short of the draw's own timeout
		await vi.advanceTimersByTimeAsync(DRAWER_IDLE_MS - 20_000);
		const drawHeld = createGate();
		drawer.onDraw = async () => {
			await drawHeld.opened;
		};
		const saving = saveAsViewer(
			origin,
			"fig.jis.png",
			serializeAsViewer(movedDoc()),
			latestDocFrame(viewer)?.revision ?? "",
		);
		await expect.poll(() => drawRequests(drawerWindow).length).toBe(1);
		// A canvas file on display, so only the draw in the air keeps the drawer
		await client.callTool("open_canvas", {
			path: join(imageDir, "other.jis.json"),
		});

		const host = runtime.getHost();
		if (host === null) {
			throw new Error("open_canvas left no host");
		}
		// The fake drawer answers nothing while it draws, a close included, so the
		// socket alone would not show a close asked for
		const closingDrawer = vi.spyOn(host, "closeDrawer");

		await vi.advanceTimersByTimeAsync(21_000);
		expect(closingDrawer).not.toHaveBeenCalled();
		drawHeld.open();
		await saving;
		// The save's draw armed the close again, and nothing holds it now
		await vi.advanceTimersByTimeAsync(DRAWER_IDLE_MS + 1_000);

		await expect
			.poll(() => drawerWindow.socket.readyState)
			.toBe(WebSocket.CLOSED);
	});

	it("is not disarmed for the host running by a person's save drawn on the host it replaced", async () => {
		useAdvancingFakeTimers();
		const { imagePath, viewer, origin } = await openImageInViewer();
		await expect.poll(() => windowsOf("drawer").length).toBe(1);
		const drawHeld = createGate();
		drawer.onDraw = async () => {
			await drawHeld.opened;
		};
		// Holds the image's lock through the switch below: the first write is
		// drawn on the old host and fails as it closes; the second, queued ahead
		// of the person's save, waits for the host lock and is drawn on the new
		// host, which arms its drawer's close
		const firstAdding = client.callTool("add_objects", {
			path: imagePath,
			objects: [{ type: "rect", x: 300, y: 40 }],
		});
		await expect
			.poll(() => drawRequests(windowsOf("drawer")[0]).length)
			.toBe(1);
		const secondAdding = client.callTool("add_objects", {
			path: imagePath,
			objects: [{ type: "rect", x: 500, y: 40, text: "second" }],
		});
		// Lets the second write queue on the image's lock first
		await new Promise((resolve) => setTimeout(resolve, 50));
		const saving = saveAsViewer(
			origin,
			"fig.jis.png",
			serializeAsViewer(movedDoc()),
			latestDocFrame(viewer)?.revision ?? "",
		).catch(() => null);
		await new Promise((resolve) => setTimeout(resolve, 50));
		drawer.onDraw = null;
		// The held draw is let go of by the old host closing, not by the test
		const opening = client.callTool("open_canvas", {
			path: join(canvasDir, "next.jis.json"),
		});
		await vi.advanceTimersByTimeAsync(5_000);
		const [firstAdded] = await Promise.all([
			firstAdding,
			secondAdding,
			opening,
			saving,
		]);
		drawHeld.open();
		expect(firstAdded.text).toMatch(/^error: failed to draw the image: /);
		const nextHost = runtime.getHost();
		expect(nextHost?.workspaceRoot).toBe(canvasDir);
		const nextDrawers = windowsOf("drawer").slice(1);
		expect(nextDrawers).toHaveLength(1);

		await vi.advanceTimersByTimeAsync(DRAWER_IDLE_MS + 1_000);

		await expect
			.poll(() => nextDrawers[0].socket.readyState)
			.toBe(WebSocket.CLOSED);
		expect(runtime.getHost()).toBe(nextHost);
	});
});

describe("the drawer's open and close", () => {
	it("waits out a close under way before it opens, putting up a drawer of its own", async () => {
		const imagePath = await writeImage("fig.jis.png", "png", startDoc());
		await client.callTool("add_objects", {
			path: imagePath,
			objects: [{ type: "rect", x: 300, y: 40 }],
		});
		const host = runtime.getHost();
		if (host === null) {
			throw new Error("the draw started no host");
		}
		const [firstDrawer] = windowsOf("drawer");
		drawer.closeDelayMs = 300;

		const closing = host.closeDrawer();
		const opened = await host.openDrawer();
		await closing;

		expect(opened).toEqual({ ok: true, didOpenWindow: true });
		expect(firstDrawer.socket.readyState).toBe(WebSocket.CLOSED);
		await expect
			.poll(() => windowsOf("drawer")[1]?.socket.readyState)
			.toBe(WebSocket.OPEN);
	});
});

describe("export_image to a .jis.png / .jis.svg", () => {
	/** The document on display in these tests: two boxes */
	const shownDoc = (): CanvasDoc =>
		toCanvasDoc([
			{ id: "box", type: "rect", x: 40, y: 40, width: 160, height: 80 },
			{ id: "shown", type: "rect", x: 240, y: 40, width: 80, height: 80 },
		]);

	/** Writes a canvas file carrying shownDoc into imageDir and opens it in a visible window */
	const openCanvasBesideImages = async (): Promise<string> => {
		const canvasPath = join(imageDir, "shown.jis.json");
		await writeFile(canvasPath, serializeAsViewer(shownDoc()), "utf8");
		const opened = await client.callTool("open_canvas", { path: canvasPath });
		expect(opened.text).toMatch(/^opened shown\.jis\.json — viewer: /);
		await expect.poll(() => windowsOf("visible").length).toBe(1);
		return canvasPath;
	};

	it.each(["png", "svg"] as const)(
		"writes the saved file on display as a .jis.%s carrying it, which the document tools then edit",
		async (format) => {
			await openCanvasBesideImages();
			const outputPath = join(imageDir, `out.jis.${format}`);

			const exported = await client.callTool("export_image", {
				output: outputPath,
			});

			const written = await readFile(outputPath);
			expect(exported.text).toBe(
				`wrote ${outputPath} (${format.toUpperCase()}, ${written.length} bytes), carrying the diagram; open_canvas and the document tools can edit it`,
			);
			expect(await readEmbeddedDoc(outputPath, format)).toEqual(shownDoc());
			if (format === "png") {
				expect(readPngTextChunk(written, DRAWN_BY_KEYWORD)).toBe("fake-drawer");
			}
			// Drawn by the drawer as a document tool's write is, never asked of the
			// viewer, at the render defaults
			expect(drawRequests(windowsOf("visible")[0])).toEqual([]);
			const [drawn] = drawRequests(windowsOf("drawer")[0]);
			expect(drawn.margin).toBe(40);
			expect(drawn.format === "png" ? drawn.scale : 1).toBe(1);
			const added = await client.callTool("add_objects", {
				path: outputPath,
				objects: [{ type: "rect", x: 400, y: 40, text: "added" }],
			});
			expect(added.text).not.toContain("error:");
			expect(
				JSON.stringify(await readEmbeddedDoc(outputPath, format)),
			).toContain('"added"');
			// The file on display is left as it was
			expect(runtime.getHost()?.getOpenPath()).toBe("shown.jis.json");
		},
	);

	it("writes the document an image on display carries", async () => {
		const { imagePath } = await openImageInViewer();
		const outputPath = join(imageDir, "copy.jis.svg");

		const exported = await client.callTool("export_image", {
			output: outputPath,
		});

		expect(exported.text).toMatch(/^wrote .* \(SVG, \d+ bytes\), carrying/);
		expect(await readEmbeddedDoc(outputPath, "svg")).toEqual(
			await readEmbeddedDoc(imagePath, "png"),
		);
	});

	it("replaces an image already at the output, carrying another diagram", async () => {
		await openCanvasBesideImages();
		const outputPath = await writeImage("out.jis.png", "png", movedDoc());

		const exported = await client.callTool("export_image", {
			output: outputPath,
		});

		expect(exported.text).toMatch(/^wrote /);
		expect(await readEmbeddedDoc(outputPath, "png")).toEqual(shownDoc());
	});

	it("refuses to write over the file on display, drawing nothing", async () => {
		const { imagePath } = await openImageInViewer();
		const before = await readFile(imagePath);

		const exported = await client.callTool("export_image", {
			output: imagePath,
		});

		expect(exported.text).toBe(
			`error: ${imagePath} is the file on display, which export_image does not write over; name another .jis.png / .jis.svg`,
		);
		expect((await readFile(imagePath)).equals(before)).toBe(true);
		expect(drawRequests(windowsOf("drawer")[0] ?? { frames: [] })).toEqual([]);
	});

	it.skipIf(process.platform === "win32")(
		"refuses a link leading to the file on display",
		async () => {
			const { imagePath } = await openImageInViewer();
			const linkPath = join(imageDir, "alias.jis.png");
			await symlink(imagePath, linkPath);
			const before = await readFile(imagePath);

			const exported = await client.callTool("export_image", {
				output: linkPath,
			});

			expect(exported.text).toMatch(/^error: .* is the file on display/);
			expect((await readFile(imagePath)).equals(before)).toBe(true);
		},
	);

	it("refuses an output that has come on display while the call waited for its lock", async () => {
		await openCanvasBesideImages();
		const outputPath = await writeImage("out.jis.png", "png", movedDoc());
		const drawHeld = createGate();
		drawer.onDraw = async () => {
			await drawHeld.opened;
		};
		// A write to the output holds its lock while the export queues behind it.
		// The export is called on the runtime, since the tool would wait for that
		// write before it read the file on display
		const adding = client.callTool("add_objects", {
			path: outputPath,
			objects: [{ type: "rect", x: 300, y: 40 }],
		});
		await expect
			.poll(() => windowsOf("drawer").flatMap(drawRequests).length)
			.toBe(1);
		const exporting = runtime.exportCanvasAsImage(outputPath);
		await new Promise((resolve) => setTimeout(resolve, 100));
		await runtime.getHost()?.openFile("out.jis.png");
		drawer.onDraw = null;
		drawHeld.open();
		await adding;

		await expect(exporting).rejects.toThrow(
			`${outputPath} is the file on display, which export_image does not write over`,
		);
		expect((await readEmbeddedDoc(outputPath, "png")).root).toHaveLength(2);
	});

	it.each([
		[
			"a directory under it",
			(): string => join(imageDir, "sub", "out.jis.png"),
		],
		["another directory", (): string => join(canvasDir, "out.jis.png")],
	])(
		"refuses an output in %s, drawing and writing nothing",
		async (_label, calcOutputPath) => {
			await openCanvasBesideImages();
			await mkdir(join(imageDir, "sub"));
			const outputPath = calcOutputPath();

			const exported = await client.callTool("export_image", {
				output: outputPath,
			});

			expect(exported.text).toBe(
				`error: ${outputPath} is not in ${imageDir}, the directory of the canvas on display: a .jis.png / .jis.svg is written only beside it, since the image files the diagram names are read relative to the file carrying it`,
			);
			await expect(readFile(outputPath)).rejects.toThrow();
			expect(windowsOf("drawer")).toEqual([]);
		},
	);

	it.skipIf(process.platform === "win32")(
		"refuses a link beside the file on display that leads out of its directory",
		async () => {
			await openCanvasBesideImages();
			const outsidePath = await (async () => {
				const outsideImage = join(canvasDir, "outside.jis.png");
				await writeFile(
					outsideImage,
					embedCanvasImageSource(BLANK_PNG, "png", movedDoc()),
				);
				return outsideImage;
			})();
			const before = await readFile(outsidePath);
			await symlink(outsidePath, join(imageDir, "escape.jis.png"));

			const exported = await client.callTool("export_image", {
				output: join(imageDir, "escape.jis.png"),
			});

			expect(exported.text).toMatch(/^error: .* is not in /);
			expect((await readFile(outsidePath)).equals(before)).toBe(true);
		},
	);

	it("refuses an output that is a directory, drawing nothing", async () => {
		await openCanvasBesideImages();
		await mkdir(join(imageDir, "folder.jis.png"));

		const exported = await client.callTool("export_image", {
			output: join(imageDir, "folder.jis.png"),
		});

		expect(exported.text).toMatch(/^error: .*folder\.jis\.png is a directory/);
		expect(windowsOf("drawer")).toEqual([]);
	});

	it("writes nothing, leaving an image already there, when it cannot be drawn", async () => {
		drawer.launchFailure = "no Chromium was found on this machine";
		await openCanvasBesideImages();
		const outputPath = await writeImage("out.jis.png", "png", movedDoc());
		const before = await readFile(outputPath);

		const exported = await client.callTool("export_image", {
			output: outputPath,
		});

		expect(exported.text).toMatch(
			/^error: failed to draw the image: .*no Chromium was found on this machine/,
		);
		expect((await readFile(outputPath)).equals(before)).toBe(true);
	});

	it("fails with the reason when the file on display does not load, writing nothing", async () => {
		const canvasPath = await openCanvasBesideImages();
		await writeFile(canvasPath, "{ not json", "utf8");
		const outputPath = join(imageDir, "out.jis.png");

		const exported = await client.callTool("export_image", {
			output: outputPath,
		});

		expect(exported.text).toMatch(/^error: file is not a valid CanvasDoc/);
		await expect(readFile(outputPath)).rejects.toThrow();
	});

	it("adds the placeholder sentence to the reply", async () => {
		drawer.answerText =
			"1 image shape(s) were drawn into the image as placeholders";
		await openCanvasBesideImages();

		const exported = await client.callTool("export_image", {
			output: join(imageDir, "out.jis.png"),
		});

		expect(exported.text).toMatch(
			/^wrote .*can edit it\n1 image shape\(s\) were drawn into the image as placeholders$/,
		);
	});

	it("starts the output's change record over: unknown to a session that had read it, nothing to one that had not", async () => {
		await openCanvasBesideImages();
		const outputPath = await writeImage("out.jis.png", "png", movedDoc());
		await client.callTool("get_changes", { path: outputPath });
		const otherClient = await connectMcpTestClient({ runtime });
		onTestFinished(() => otherClient.close());

		await client.callTool("export_image", { output: outputPath });
		const readByToucher = await client.callTool("get_changes", {
			path: outputPath,
		});
		const readByOther = await otherClient.callTool("get_changes", {
			path: outputPath,
		});

		expect(JSON.parse(readByToucher.text)).toMatchObject({
			unknown: expect.stringContaining("export_image wrote over it"),
		});
		const otherReport = JSON.parse(readByOther.text) as {
			changes: unknown[];
			unknown?: string;
		};
		expect(otherReport.unknown).toBeUndefined();
		expect(otherReport.changes).toEqual([]);
	});
});

describe("an image carrying a page document", () => {
	/** A page document of one paragraph */
	const pageDoc = (text = "はじめに"): CanvasDoc =>
		toCanvasDoc([
			{
				id: "body",
				type: "page",
				children: [{ id: "p1", type: "paragraph", text }],
			},
		]);

	/** The error bar's frame, as the window is sent it */
	const refusedFrame = (relPath: string) => ({
		type: "docError",
		relPath,
		message: PAGE_IMAGE_DISPLAY_REFUSAL,
		viewOnly: false,
	});

	it.each(["png", "svg"] as const)(
		"is read by the document tools and not written, a .jis.%s, before a browser is asked for",
		async (format) => {
			const imagePath = await writeImage(
				`page.jis.${format}`,
				format,
				pageDoc(),
			);
			const before = await readFile(imagePath);

			const read = await client.callTool("get_text", {
				path: imagePath,
				id: "p1",
			});
			const written = await client.callTool("set_texts", {
				path: imagePath,
				entries: [{ id: "p1", text: "おわりに" }],
			});

			expect(read.text).toBe('the text of "p1" is "はじめに"');
			expect(written.text).toBe(
				"error: failed to draw the image: a page document cannot be drawn as a picture yet",
			);
			expect((await readFile(imagePath)).equals(before)).toBe(true);
			expect(runtime.getHost()).toBeNull();
			expect(launchViewer).not.toHaveBeenCalled();
		},
	);

	it.each(["png", "svg"] as const)(
		"is refused by open_canvas, a .jis.%s, which says what to open instead and starts no host",
		async (format) => {
			const imagePath = await writeImage(
				`page.jis.${format}`,
				format,
				pageDoc(),
			);

			const opened = await client.callTool("open_canvas", { path: imagePath });

			expect(opened.text).toBe(
				"error: a page document cannot be drawn as a picture yet, so nothing changed in the viewer could be saved to this image; open a .jis file holding the document instead",
			);
			expect(runtime.getHost()).toBeNull();
			expect(launchViewer).not.toHaveBeenCalled();
		},
	);

	it("is told to the windows as an error, not sent to them, when the image on display comes to carry one", async () => {
		const { viewer } = await openImageInViewer();

		await writeImage("fig.jis.png", "png", pageDoc());

		await expect.poll(() => framesOf(viewer, "docError").length).toBe(1);
		await new Promise((resolve) => setTimeout(resolve, WATCH_SETTLE_MS));
		expect(framesOf(viewer, "docError")).toEqual([refusedFrame("fig.jis.png")]);
		expect(framesOf(viewer, "docChanged")).toEqual([]);
		// A screen tool answers with the reason rather than from the drawing before it
		const captured = await client.callTool("get_selection", {});
		expect(captured.text).toBe(
			`error: the file on display, fig.jis.png, cannot be read, so the viewer has nothing current to answer from: ${PAGE_IMAGE_DISPLAY_REFUSAL}`,
		);
		// The drawing coming back is news again, though it is the text sent before
		await writeImage("fig.jis.png", "png", startDoc());
		await expect
			.poll(() => framesOf(viewer, "docChanged").map(({ docText }) => docText))
			.toEqual([mirroredText(startDoc())]);
	});

	it("is put on display as an error by openFile, though the canvas file shown before holds the same text", async () => {
		const pageText = mirroredText(pageDoc());
		await writeFile(join(imageDir, "page.jis.json"), pageText, "utf8");
		await writeImage("page.jis.png", "png", pageDoc());
		const host = await startCanvasHost({
			workspaceRoot: imageDir,
			shouldOpenBrowser: false,
			withFileLock: createPathLock(),
		});
		try {
			await connectWindow(host.url, "visible", 0);
			const [viewer] = windowsOf("visible");

			await host.openFile("page.jis.json");
			await host.openFile("page.jis.png");

			await expect.poll(() => framesOf(viewer, "docError").length).toBe(1);
			expect(framesOf(viewer, "docError")).toEqual([
				refusedFrame("page.jis.png"),
			]);
			expect(
				framesOf(viewer, "openCanvas").map(({ relPath }) => relPath),
			).toEqual(["page.jis.json"]);
		} finally {
			await host.close();
		}
	});

	it("is not written over by a person's save made on the drawing it held before", async () => {
		const { imagePath, viewer, origin } = await openImageInViewer();
		const openedRevision = latestDocFrame(viewer)?.revision ?? "";
		await writeImage("fig.jis.png", "png", pageDoc());
		const before = await readFile(imagePath);

		const saved = await saveAsViewer(
			origin,
			"fig.jis.png",
			serializeAsViewer(movedDoc()),
			openedRevision,
		);

		expect(saved).toEqual({
			status: IMAGE_NOT_WRITTEN_STATUS,
			body: {
				error:
					"the image on disk now carries a page document, which cannot be shown here, so nothing was written",
			},
		});
		expect((await readFile(imagePath)).equals(before)).toBe(true);
		await expect
			.poll(() => framesOf(viewer, "docError"))
			.toEqual([refusedFrame("fig.jis.png")]);
		expect(framesOf(viewer, "docChanged")).toEqual([]);
	});

	it("is not made by a person's save, nothing being drawn for it", async () => {
		const { imagePath, viewer, origin } = await openImageInViewer();
		const before = await readFile(imagePath);

		const saved = await saveAsViewer(
			origin,
			"fig.jis.png",
			serializeAsViewer(pageDoc()),
			latestDocFrame(viewer)?.revision ?? "",
		);

		expect(saved).toEqual({
			status: IMAGE_NOT_WRITTEN_STATUS,
			body: {
				error:
					"the image could not be drawn, so nothing was written: a page document cannot be drawn as a picture yet",
			},
		});
		expect((await readFile(imagePath)).equals(before)).toBe(true);
		expect(windowsOf("drawer").flatMap(drawRequests)).toEqual([]);
	});

	it.each(["png", "svg"] as const)(
		"is not made by export_image to a .jis.%s, the page document on display",
		async (format) => {
			const canvasPath = join(imageDir, "page.jis.json");
			await writeFile(canvasPath, serializeAsViewer(pageDoc()), "utf8");
			const opened = await client.callTool("open_canvas", {
				path: canvasPath,
			});
			expect(opened.text).toMatch(/^opened page\.jis\.json — viewer: /);
			const outputPath = join(imageDir, `out.jis.${format}`);

			const exported = await client.callTool("export_image", {
				output: outputPath,
			});

			expect(exported.text).toBe(
				"error: failed to draw the image: a page document cannot be drawn as a picture yet",
			);
			await expect(readFile(outputPath)).rejects.toThrow();
			expect(windowsOf("drawer")).toEqual([]);
		},
	);
});
