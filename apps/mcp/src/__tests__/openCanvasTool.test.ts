// The two tools that own the viewer's lifetime, driven through the MCP protocol
// itself. No browser is opened: the environment is set to put no window up, and
// the headless path is pointed at an executable that is not there, so what is
// under test is the tool layer rather than whatever browser the machine has.

import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import WebSocket from "ws";

import { readSessionToken } from "./hostSession";
import { connectMcpTestClient, type McpTestClient } from "./mcpTestClient";
import { VIEWER_STUB_HTML } from "./viewerStubHtml";
import {
	HEADLESS_VIEWER_QUERY,
	type CanvasHostServerMessage,
} from "../shared/canvasHostProtocol";
import { REVISION_HEADER, SESSION_TOKEN_HEADER } from "../shared/fileApiRoute";

/**
 * Named as the headless browser. Nothing is there, so the launch fails the same
 * way on every machine instead of putting up a real window
 */
const MISSING_BROWSER_PATH = join(tmpdir(), "jiscribe-mcp-no-such-browser");

let client: McpTestClient;
let viewerRoot: string;
let workspaceRoot: string;
let otherWorkspaceRoot: string;
const previousEnv: Record<string, string | undefined> = {};

const emptyDocText = '{"version":1,"root":[]}\n';

/** What a reply ends with when a person's window shows the file view-only */
const VIEW_ONLY_NOTE_PATTERN = / \(view-only: .*select_objects.*\)$/;

/** The sockets standing in for windows, closed after each test */
const openSockets: WebSocket[] = [];

/** The URL a reply names, read the way the e2e suite reads it */
const viewerUrlOf = (text: string): string => {
	const url = /viewer: (\S+)/.exec(text)?.[1];
	if (url === undefined) {
		throw new Error(`no viewer URL in the reply: ${text}`);
	}
	return url;
};

/**
 * Connects in place of a window, recording what the host sends it. It closes
 * when the host asks, as a real window does, so close_canvas folds the host.
 *
 * @param viewerUrl The host's own URL
 * @param isHeadless Whether it stands in for a window nobody sees
 * @returns The frames it was sent, in order, filled in as they arrive
 */
const connectWindow = async (
	viewerUrl: string,
	isHeadless: boolean,
): Promise<CanvasHostServerMessage[]> => {
	const socket = new WebSocket(
		`${viewerUrl.replace("http", "ws")}/ws?token=${await readSessionToken(viewerUrl)}${isHeadless ? `&${HEADLESS_VIEWER_QUERY}` : ""}`,
	);
	openSockets.push(socket);
	const frames: CanvasHostServerMessage[] = [];
	socket.on("message", (data) => {
		const frame = JSON.parse(String(data)) as CanvasHostServerMessage;
		frames.push(frame);
		if (frame.type === "closeViewer") {
			socket.close();
		}
	});
	await new Promise<void>((resolve, reject) => {
		socket.once("open", resolve);
		socket.once("error", reject);
	});
	return frames;
};

/** The viewOnly of the openCanvas frames a window was sent, in order */
const openedViewOnly = (frames: CanvasHostServerMessage[]): unknown[] =>
	frames.flatMap((frame) =>
		frame.type === "openCanvas" ? [frame.viewOnly] : [],
	);

beforeAll(async () => {
	viewerRoot = await mkdtemp(join(tmpdir(), "jiscribe-mcp-viewer-"));
	await writeFile(join(viewerRoot, "index.html"), VIEWER_STUB_HTML, "utf8");
	for (const name of [
		"JISCRIBE_MCP_VIEWER_ROOT",
		"JISCRIBE_MCP_NO_OPEN",
		"JISCRIBE_MCP_BROWSER",
	]) {
		previousEnv[name] = process.env[name];
	}
	process.env.JISCRIBE_MCP_VIEWER_ROOT = viewerRoot;
	process.env.JISCRIBE_MCP_NO_OPEN = "1";
	process.env.JISCRIBE_MCP_BROWSER = MISSING_BROWSER_PATH;
	workspaceRoot = await mkdtemp(join(tmpdir(), "jiscribe-mcp-ws-"));
	otherWorkspaceRoot = await mkdtemp(join(tmpdir(), "jiscribe-mcp-ws2-"));
	client = await connectMcpTestClient();
});

afterEach(async () => {
	// Leaves no host holding a port for the next test
	await client.callTool("close_canvas", {});
	for (const socket of openSockets.splice(0)) {
		socket.close();
	}
});

afterAll(async () => {
	await client.close();
	for (const [name, value] of Object.entries(previousEnv)) {
		if (value === undefined) {
			delete process.env[name];
		} else {
			process.env[name] = value;
		}
	}
	await rm(viewerRoot, { recursive: true, force: true });
	await rm(workspaceRoot, { recursive: true, force: true });
	await rm(otherWorkspaceRoot, { recursive: true, force: true });
});

describe("open_canvas", () => {
	it("creates a canvas that is not there yet and hands back the URL", async () => {
		const path = join(workspaceRoot, "new.jis.json");

		const result = await client.callTool("open_canvas", { path });

		expect(result.isError).toBe(false);
		expect(result.text).toMatch(
			/^created and opened new\.jis\.json — viewer: http:\/\/127\.0\.0\.1:\d+$/,
		);
		expect(await readFile(path, "utf8")).toContain('"version": 1');
	});

	it("leaves a file that is already there as it is", async () => {
		const path = join(workspaceRoot, "existing.jis.json");
		await writeFile(path, emptyDocText, "utf8");

		const result = await client.callTool("open_canvas", { path });

		expect(result.text).toMatch(/^opened existing\.jis\.json — viewer: /);
		expect(await readFile(path, "utf8")).toBe(emptyDocText);
	});

	it("moves the file API with it when told to open another directory", async () => {
		// The host serves one directory, so a file elsewhere restarts it. What
		// proves the restart is where the write endpoint now lands
		await client.callTool("open_canvas", {
			path: join(workspaceRoot, "first.jis.json"),
		});
		const result = await client.callTool("open_canvas", {
			path: join(otherWorkspaceRoot, "second.jis.json"),
		});

		expect(result.text).toMatch(/^created and opened second\.jis\.json/);
		const viewerUrl = /viewer: (\S+)$/.exec(result.text)?.[1];
		// The write goes the way the viewer's own does: the token this host handed
		// out, and the file it is showing
		const token = await readSessionToken(String(viewerUrl));
		const writeFileThrough = async (revision: string): Promise<Response> =>
			await fetch(`${viewerUrl}/api/file?path=second.jis.json`, {
				method: "PUT",
				headers: {
					[SESSION_TOKEN_HEADER]: token,
					[REVISION_HEADER]: revision,
				},
				body: emptyDocText,
			});
		// The revision is the host's to give out, so it is taken from the refusal
		// rather than worked out here (the viewer takes it off the frame it opened
		// the canvas with)
		const refused = await writeFileThrough("not-the-revision-it-holds");
		expect(refused.status).toBe(412);
		const response = await writeFileThrough(
			String(((await refused.json()) as { revision: string }).revision),
		);
		expect(response.status).toBe(200);
		expect(
			await readFile(join(otherWorkspaceRoot, "second.jis.json"), "utf8"),
		).toBe(emptyDocText);
	});

	it("refuses a relative path", async () => {
		const result = await client.callTool("open_canvas", {
			path: "relative.jis.json",
		});

		expect(result.text).toMatch(/^error: path must be an absolute path/);
	});

	it("refuses to open a file it cannot parse", async () => {
		// Opening a broken file shows an empty screen and says nothing about why
		const path = join(workspaceRoot, "broken.jis.json");
		await writeFile(path, "{ not json", "utf8");

		const result = await client.callTool("open_canvas", { path });

		expect(result.text).toMatch(/^error: /);
		expect(result.text).toContain("syntax error");
	});

	it("says the canvas was opened but no eye could be put on it", async () => {
		// The file is opened either way; what fails is the window the on-screen
		// tools need, and the AI is told so rather than finding out by the next
		// capture timing out
		const result = await client.callTool("open_canvas", {
			path: join(workspaceRoot, "headless.jis.json"),
			headless: true,
		});

		expect(result.text).toMatch(
			/^error: created and opened headless\.jis\.json/,
		);
		expect(result.text).toContain("no headless viewer could be opened");
		expect(result.text).toContain(MISSING_BROWSER_PATH);
	});
});

describe("open_canvas with viewOnly", () => {
	it("carries it to the windows, and an open without it takes it back", async () => {
		const path = join(workspaceRoot, "view-only.jis.json");
		const opened = await client.callTool("open_canvas", { path });
		const frames = await connectWindow(viewerUrlOf(opened.text), false);
		await expect.poll(() => openedViewOnly(frames)).toEqual([false]);

		await client.callTool("open_canvas", { path, viewOnly: true });
		await expect.poll(() => openedViewOnly(frames)).toEqual([false, true]);
		await client.callTool("open_canvas", { path });

		await expect
			.poll(() => openedViewOnly(frames))
			.toEqual([false, true, false]);
	});

	it("says so after the URL when it puts the user's window up", async () => {
		// The window is not connected yet when the reply is made, so what decides
		// it is that a window was asked for
		const result = await client.callTool("open_canvas", {
			path: join(workspaceRoot, "view-only-new.jis.json"),
			viewOnly: true,
		});

		expect(result.text).toMatch(
			/^created and opened view-only-new\.jis\.json — viewer: http:\/\/127\.0\.0\.1:\d+ \(view-only: /,
		);
		expect(result.text).toMatch(VIEW_ONLY_NOTE_PATTERN);
		expect(viewerUrlOf(result.text)).toMatch(/^http:\/\/127\.0\.0\.1:\d+$/);
	});

	it("says so on a headless open the user's window already connected shows", async () => {
		const path = join(workspaceRoot, "view-only-headless.jis.json");
		const opened = await client.callTool("open_canvas", { path });
		await connectWindow(viewerUrlOf(opened.text), false);

		const result = await client.callTool("open_canvas", {
			path,
			headless: true,
			viewOnly: true,
		});

		expect(result.text).toMatch(/in the viewer window already open/);
		expect(result.text).toMatch(VIEW_ONLY_NOTE_PATTERN);
	});

	it("says nothing of it on a headless open no window of the user's shows", async () => {
		const path = join(workspaceRoot, "view-only-eye.jis.json");
		const opened = await client.callTool("open_canvas", { path });
		await connectWindow(viewerUrlOf(opened.text), true);

		const result = await client.callTool("open_canvas", {
			path,
			headless: true,
			viewOnly: true,
		});

		expect(result.text).toMatch(
			/^opened view-only-eye\.jis\.json in the viewer window already open — viewer: http:\/\/127\.0\.0\.1:\d+$/,
		);
	});

	it("leaves the reply as it was when false", async () => {
		const path = join(workspaceRoot, "view-only-false.jis.json");
		await writeFile(path, emptyDocText, "utf8");
		const omitted = await client.callTool("open_canvas", { path });

		const result = await client.callTool("open_canvas", {
			path,
			viewOnly: false,
		});

		expect(result.text).toBe(omitted.text);
		expect(result.text).toMatch(
			/^opened view-only-false\.jis\.json — viewer: \S+$/,
		);
	});

	it("still refuses an argument it does not know", async () => {
		const result = await client.callTool("open_canvas", {
			path: join(workspaceRoot, "view-only-typo.jis.json"),
			viewonly: true,
		});

		expect(result.isError).toBe(true);
		expect(result.text).toContain("Unrecognized key");
	});
});

describe("close_canvas", () => {
	it("says so when nothing is open", async () => {
		expect((await client.callTool("close_canvas", {})).text).toBe(
			"no canvas viewer is open",
		);
	});

	it("stops the server a viewerless open left running", async () => {
		await client.callTool("open_canvas", {
			path: join(workspaceRoot, "toclose.jis.json"),
		});

		expect((await client.callTool("close_canvas", {})).text).toBe(
			"no viewer window was open; stopped the local server",
		);
	});

	it("gives the port back, so opening again works", async () => {
		const path = join(workspaceRoot, "again.jis.json");
		const firstResult = await client.callTool("open_canvas", { path });
		await client.callTool("close_canvas", {});

		const secondResult = await client.callTool("open_canvas", { path });

		expect(secondResult.text).toBe(
			firstResult.text.replace("created and ", ""),
		);
	});
});
