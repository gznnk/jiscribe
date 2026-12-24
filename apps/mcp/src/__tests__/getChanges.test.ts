// get_changes, driven through the MCP protocol: what a session is told changed in
// a file, write by write, and from where. The file is written by the test to stand
// for another editor, by the tools of a second server on the same runtime to
// stand for another session, and through the host's file API and WebSocket to
// stand for the viewer. No browser is opened.

import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { MAX_DESCRIBE_CHARS } from "@jiscribe/ai-tools";
import type * as aiToolsApplyModule from "@jiscribe/ai-tools/apply";
import {
	afterAll,
	afterEach,
	beforeAll,
	beforeEach,
	describe,
	expect,
	it,
	vi,
} from "vitest";
import WebSocket from "ws";

import { readSessionToken } from "./hostSession";
import { connectMcpTestClient, type McpTestClient } from "./mcpTestClient";
import { VIEWER_STUB_HTML } from "./viewerStubHtml";
import type * as canvasChangeLogModule from "../canvasChangeLog";
import { MAX_CHANGE_VALUE_CHARS } from "../canvasChangeReport";
import { calcDocRevision } from "../host/docRevision";
import { createJiscribeMcpRuntime, type JiscribeMcpRuntime } from "../server";
import type { CanvasHostClientMessage } from "../shared/canvasHostProtocol";
import { REVISION_HEADER, SESSION_TOKEN_HEADER } from "../shared/fileApiRoute";

const { observedWriters, unknownPropOnWrite } = vi.hoisted(() => ({
	/** Every writer the change logs made in this file were told of, in order */
	observedWriters: [] as canvasChangeLogModule.CanvasChangeWriter[],
	/**
	 * While set, every document a tool hands over to be written carries one
	 * property the parser drops, as a tool writing something the format does not
	 * hold would
	 */
	unknownPropOnWrite: { isOn: false },
}));

vi.mock("../canvasChangeLog", async (importOriginal) => {
	const actual = await importOriginal<typeof canvasChangeLogModule>();
	return {
		...actual,
		createCanvasChangeLog: (): canvasChangeLogModule.CanvasChangeLog => {
			const changeLog = actual.createCanvasChangeLog();
			return {
				...changeLog,
				observe: (filePath, doc, writer) => {
					observedWriters.push(writer);
					changeLog.observe(filePath, doc, writer);
				},
			};
		},
	};
});

vi.mock("@jiscribe/ai-tools/apply", async (importOriginal) => {
	const actual = await importOriginal<typeof aiToolsApplyModule>();
	return {
		...actual,
		applyCanvasOp: (
			op: Parameters<typeof actual.applyCanvasOp>[0],
			target: Parameters<typeof actual.applyCanvasOp>[1],
			...rest: unknown[]
		) =>
			(actual.applyCanvasOp as (...args: unknown[]) => unknown)(
				op,
				{
					...target,
					replaceDoc: (doc: Parameters<typeof target.replaceDoc>[0]) => {
						target.replaceDoc(
							unknownPropOnWrite.isOn
								? {
										...doc,
										root: doc.root.map((o) => ({ ...o, unheardOf: 1 })),
									}
								: doc,
						);
					},
				},
				...rest,
			),
	};
});

/** Named as the headless browser; nothing is there, so none is ever put up */
const MISSING_BROWSER_PATH = join(tmpdir(), "jiscribe-mcp-no-such-browser");

/** What get_changes answers, as parsed from its text */
type ChangesReply = {
	position: string;
	changes?: Record<string, unknown>[];
	ownWrites?: number;
	more?: boolean;
	unknown?: string;
};

let viewerRoot: string;
let workspaceRoot: string;
const previousEnv: Record<string, string | undefined> = {};
const openClients: McpTestClient[] = [];
const openRuntimes: JiscribeMcpRuntime[] = [];
const openSockets: WebSocket[] = [];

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
});

beforeEach(async () => {
	workspaceRoot = await mkdtemp(join(tmpdir(), "jiscribe-mcp-ws-"));
});

afterEach(async () => {
	unknownPropOnWrite.isOn = false;
	observedWriters.length = 0;
	for (const socket of openSockets.splice(0)) {
		socket.close();
	}
	for (const client of openClients.splice(0)) {
		await client.callTool("close_canvas", {});
		await client.close();
	}
	for (const runtime of openRuntimes.splice(0)) {
		await runtime.close();
	}
	await rm(workspaceRoot, { recursive: true, force: true });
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

/** A client on a server of its own, or on the runtime given */
const connect = async (
	runtime?: JiscribeMcpRuntime,
): Promise<McpTestClient> => {
	const client = await connectMcpTestClient(
		runtime === undefined ? undefined : { runtime },
	);
	openClients.push(client);
	return client;
};

/** A runtime two servers can share, as two sessions of one process do */
const makeSharedRuntime = (): JiscribeMcpRuntime => {
	const runtime = createJiscribeMcpRuntime();
	openRuntimes.push(runtime);
	return runtime;
};

const rect = (id: string, x = 0): Record<string, unknown> => ({
	type: "rect",
	id,
	x,
	y: 0,
	width: 100,
	height: 60,
});

/** Writes a canvas file the way another editor would, and returns its path */
const writeDoc = async (
	root: Record<string, unknown>[],
	filePath = join(workspaceRoot, "drawing.jis.json"),
): Promise<string> => {
	await writeFile(
		filePath,
		`${JSON.stringify({ version: 1, root }, null, "\t")}\n`,
		"utf8",
	);
	return filePath;
};

const getChanges = async (
	client: McpTestClient,
	path: string,
	since?: string,
): Promise<ChangesReply> => {
	const result = await client.callTool(
		"get_changes",
		since === undefined ? { path } : { path, since },
	);
	expect(result.isError).toBe(false);
	return JSON.parse(result.text) as ChangesReply;
};

/** Moves one object with a tool, failing the test if the tool refused */
const moveWithTool = async (
	client: McpTestClient,
	path: string,
	id: string,
	x: number,
): Promise<void> => {
	const result = await client.callTool("set_positions", {
		path,
		entries: [{ id, x, y: 0 }],
	});
	expect(result.text).not.toContain("error:");
};

describe("get_changes", () => {
	it("lists a write made outside this server, with the values on both sides", async () => {
		const client = await connect();
		const path = await writeDoc([rect("r1")]);
		expect(await getChanges(client, path)).toEqual({
			position: expect.stringMatching(/^[0-9a-f]{8}-0$/),
			changes: [],
		});

		await writeDoc([rect("r1", 50), rect("r2")]);

		expect((await getChanges(client, path)).changes).toEqual([
			{
				by: "outside",
				added: [{ id: "r2", type: "rect", parentId: null }],
				changed: [
					{ id: "r1", type: "rect", keys: { x: { before: 0, after: 50 } } },
				],
			},
		]);
	});

	it("leaves a key out on the side that does not hold it", async () => {
		const client = await connect();
		const path = await writeDoc([rect("r1")]);
		await getChanges(client, path);

		await writeDoc([{ ...rect("r1"), text: "hello" }]);

		expect((await getChanges(client, path)).changes).toEqual([
			{
				by: "outside",
				changed: [
					{ id: "r1", type: "rect", keys: { text: { after: "hello" } } },
				],
			},
		]);
	});

	it("counts this session's own writes rather than listing them", async () => {
		const client = await connect();
		const path = await writeDoc([rect("r1")]);

		await moveWithTool(client, path, "r1", 30);
		await moveWithTool(client, path, "r1", 60);

		const reply = await getChanges(client, path);
		expect(reply.changes).toEqual([]);
		expect(reply.ownWrites).toBe(2);
	});

	it("lists another session's tool write as a tool's", async () => {
		const runtime = makeSharedRuntime();
		const reader = await connect(runtime);
		const writer = await connect(runtime);
		const path = await writeDoc([rect("r1")]);
		await getChanges(reader, path);

		await moveWithTool(writer, path, "r1", 30);

		const reply = await getChanges(reader, path);
		expect(reply.changes).toEqual([
			{
				by: "tool",
				changed: [
					{ id: "r1", type: "rect", keys: { x: { before: 0, after: 30 } } },
				],
			},
		]);
		expect(reply.ownWrites).toBeUndefined();
	});

	it("returns nothing new on the next call", async () => {
		const client = await connect();
		const path = await writeDoc([rect("r1")]);
		await getChanges(client, path);
		await writeDoc([rect("r1", 50)]);
		const first = await getChanges(client, path);

		const second = await getChanges(client, path);

		expect(first.changes).toHaveLength(1);
		expect(second).toEqual({ position: first.position, changes: [] });
	});

	it("reads the same range again from a position it gave", async () => {
		const client = await connect();
		const path = await writeDoc([rect("r1")]);
		const start = await getChanges(client, path);
		await writeDoc([rect("r1", 50)]);
		const read = await getChanges(client, path);

		const reread = await getChanges(client, path, start.position);

		expect(reread).toEqual(read);
	});

	it.each([
		["an older position", (start: string) => start],
		[
			"a position past the newest",
			(start: string) => `${start.split("-")[0]}-99`,
		],
		["a broken position", () => "not a position"],
		["a position of another epoch", () => "00000000-0"],
	])(
		"leaves the session's place alone when given %s",
		async (_label, makeSince) => {
			const client = await connect();
			const path = await writeDoc([rect("r1")]);
			const start = await getChanges(client, path);
			await writeDoc([rect("r1", 50)]);
			await getChanges(client, path);
			await writeDoc([rect("r1", 80)]);

			await getChanges(client, path, makeSince(start.position));

			expect((await getChanges(client, path)).changes).toEqual([
				{
					by: "outside",
					changed: [
						{ id: "r1", type: "rect", keys: { x: { before: 50, after: 80 } } },
					],
				},
			]);
		},
	);

	it("answers unknown for a position the record does not reach", async () => {
		const client = await connect();
		const path = await writeDoc([rect("r1")]);
		const start = await getChanges(client, path);

		const reply = await getChanges(client, path, "00000000-0");

		expect(reply).toEqual({
			position: start.position,
			unknown: expect.stringContaining("since came from another file"),
		});
	});

	it("answers a since that is no position as one get_changes did not give", async () => {
		const client = await connect();
		const path = await writeDoc([rect("r1")]);
		const start = await getChanges(client, path);

		const reply = await getChanges(client, path, "bogus");

		expect(reply).toEqual({
			position: start.position,
			unknown:
				"since is not a position get_changes gave for this file; call get_changes without since to get the current one.",
		});
	});

	it("starts a session's first call where the session first touched the file", async () => {
		const client = await connect();
		const path = await writeDoc([rect("r1")]);
		// Reading it touches it
		expect(
			(await client.callTool("diagnose_canvas", { path })).text,
		).not.toContain("error:");

		await writeDoc([rect("r1", 50)]);

		expect((await getChanges(client, path)).changes).toEqual([
			{
				by: "outside",
				changed: [
					{ id: "r1", type: "rect", keys: { x: { before: 0, after: 50 } } },
				],
			},
		]);
	});

	it("starts from open_canvas, so an edit made after it is the first call's", async () => {
		const client = await connect();
		const path = await writeDoc([rect("r1")]);
		const opened = await client.callTool("open_canvas", { path });
		expect(opened.text).toMatch(/^opened /);

		await writeDoc([rect("r1", 50)]);

		expect((await getChanges(client, path)).changes).toEqual([
			{
				by: "outside",
				changed: [
					{ id: "r1", type: "rect", keys: { x: { before: 0, after: 50 } } },
				],
			},
		]);
	});

	it("works with no viewer and no host at all", async () => {
		const runtime = makeSharedRuntime();
		const client = await connect(runtime);
		const path = await writeDoc([rect("r1")]);
		await getChanges(client, path);
		await writeDoc([rect("r1", 50)]);

		expect((await getChanges(client, path)).changes).toHaveLength(1);
		expect(runtime.getHost()).toBeNull();
	});

	it("answers a file that cannot be read with an error", async () => {
		const client = await connect();

		const result = await client.callTool("get_changes", {
			path: join(workspaceRoot, "missing.jis.json"),
		});

		expect(result.text).toMatch(/^error: .*does not exist yet/);
	});

	it("refuses an argument it does not take", async () => {
		const client = await connect();
		const path = await writeDoc([rect("r1")]);

		const result = await client.callTool("get_changes", { path, from: "x" });

		expect(result.isError).toBe(true);
	});

	it("records no outside change for what the parser drops from a tool's write", async () => {
		const client = await connect();
		// Already in the file, so writing it again adds nothing diagnose_canvas
		// would report, and the write is not refused over it
		const path = await writeDoc([{ ...rect("r1"), unheardOf: 1 }]);
		unknownPropOnWrite.isOn = true;

		await moveWithTool(client, path, "r1", 30);
		// The file holds what the parser drops, and reading it back does not
		expect(await readFile(path, "utf8")).toContain("unheardOf");
		unknownPropOnWrite.isOn = false;

		expect(await getChanges(client, path)).toMatchObject({
			changes: [],
			ownWrites: 1,
		});
	});

	it("records an undo as the session's tool write marked as one", async () => {
		const client = await connect();
		const path = await writeDoc([rect("r1")]);
		await moveWithTool(client, path, "r1", 30);
		observedWriters.length = 0;

		expect((await client.callTool("undo", { path })).text).not.toContain(
			"error:",
		);

		expect(observedWriters).toEqual([
			{ kind: "outside" },
			{ kind: "tool", sessionId: expect.any(String), isUndo: true },
		]);
	});

	it("cuts a long value to its first characters and its length", async () => {
		const client = await connect();
		const path = await writeDoc([rect("r1")]);
		await getChanges(client, path);
		const longText = "x".repeat(MAX_CHANGE_VALUE_CHARS + 50);

		await writeDoc([{ ...rect("r1"), text: longText }]);

		const json = JSON.stringify(longText);
		expect((await getChanges(client, path)).changes).toEqual([
			{
				by: "outside",
				changed: [
					{
						id: "r1",
						type: "rect",
						keys: {
							text: {
								after: {
									truncated: json.slice(0, MAX_CHANGE_VALUE_CHARS),
									chars: json.length,
								},
							},
						},
					},
				],
			},
		]);
	});

	it("stops at the size cap and says there is more, from where it stopped", async () => {
		const client = await connect();
		// Enough objects that each write's entry is a sizeable part of the cap
		const ids = Array.from({ length: 60 }, (_, index) => `r${index}`);
		const path = await writeDoc(ids.map((id) => rect(id)));
		await getChanges(client, path);
		for (let x = 1; x <= 8; x += 1) {
			await writeDoc(ids.map((id) => rect(id, x)));
			// Read by a tool, so each write is an entry of its own
			await client.callTool("get_object", { path, id: "r0" });
		}

		const first = await getChanges(client, path);

		expect(first.more).toBe(true);
		expect(JSON.stringify(first).length).toBeLessThanOrEqual(
			MAX_DESCRIBE_CHARS,
		);
		const firstCount = first.changes?.length ?? 0;
		expect(firstCount).toBeGreaterThan(0);
		expect(firstCount).toBeLessThan(8);
		// The rest comes from the position given, and the call without since agrees
		const rest = await getChanges(client, path);
		expect(rest.more).toBeUndefined();
		expect(firstCount + (rest.changes?.length ?? 0)).toBe(8);
		expect(rest.changes?.[0]).toMatchObject({
			changed: expect.arrayContaining([
				{
					id: "r0",
					type: "rect",
					keys: { x: { before: firstCount, after: firstCount + 1 } },
				},
			]),
		});
	});

	it("gives an entry too large to carry on its own as its counts", async () => {
		const client = await connect();
		const ids = Array.from({ length: 400 }, (_, index) => `r${index}`);
		const path = await writeDoc(ids.map((id) => rect(id)));
		await getChanges(client, path);

		await writeDoc(ids.map((id) => rect(id, 1)));

		expect((await getChanges(client, path)).changes).toEqual([
			{
				by: "outside",
				tooLarge: true,
				counts: {
					added: 0,
					removed: 0,
					changed: 400,
					moved: 0,
					reordered: 0,
					fields: 0,
					followed: 0,
				},
			},
		]);
	});

	it("lists a connector that followed its shape apart from what was changed", async () => {
		const client = await connect();
		const connector = (points: { x: number; y: number }[]) => ({
			type: "connector",
			id: "c1",
			source: {
				owner: { id: "r1" },
				anchor: { kind: "connectPoint", id: "rightCenter" },
			},
			target: {
				owner: { id: "r2" },
				anchor: { kind: "connectPoint", id: "leftCenter" },
			},
			points,
		});
		const path = await writeDoc([
			rect("r1"),
			rect("r2", 300),
			connector([{ x: 200, y: 30 }]),
		]);
		await getChanges(client, path);

		await writeDoc([
			rect("r1", 50),
			rect("r2", 300),
			connector([{ x: 220, y: 30 }]),
		]);

		expect((await getChanges(client, path)).changes).toEqual([
			{
				by: "outside",
				changed: [
					{ id: "r1", type: "rect", keys: { x: { before: 0, after: 50 } } },
				],
				followed: ["c1"],
			},
		]);
	});
});

describe("get_changes with the viewer", () => {
	/**
	 * Opens the file in a host with no window, and returns its URL and the
	 * token a window would carry
	 */
	const openInHost = async (
		client: McpTestClient,
		path: string,
	): Promise<{ viewerUrl: string; token: string }> => {
		const opened = await client.callTool("open_canvas", { path });
		const viewerUrl = /viewer: (\S+)$/.exec(opened.text)?.[1];
		if (viewerUrl === undefined) {
			throw new Error(`open_canvas gave no viewer: ${opened.text}`);
		}
		return { viewerUrl, token: await readSessionToken(viewerUrl) };
	};

	it("lists a person's save as the viewer's", async () => {
		const client = await connect();
		const path = await writeDoc([rect("r1")]);
		const { viewerUrl, token } = await openInHost(client, path);
		const savedText = `${JSON.stringify({ version: 1, root: [rect("r1", 40)] })}\n`;

		const response = await fetch(
			`${viewerUrl}/api/file?path=drawing.jis.json`,
			{
				method: "PUT",
				headers: {
					[SESSION_TOKEN_HEADER]: token,
					[REVISION_HEADER]: calcDocRevision(await readFile(path, "utf8")),
				},
				body: savedText,
			},
		);
		expect(response.status).toBe(200);

		expect((await getChanges(client, path)).changes).toEqual([
			{
				by: "viewer",
				changed: [
					{ id: "r1", type: "rect", keys: { x: { before: 0, after: 40 } } },
				],
			},
		]);
	});

	/**
	 * Saves the way the viewer does, quoting the revision of what the file holds
	 * now (any revision for a file that is gone, which the host lets through)
	 */
	const putAsViewer = async (
		{ viewerUrl, token }: { viewerUrl: string; token: string },
		path: string,
		root: Record<string, unknown>[],
	): Promise<number> => {
		const currentText = await readFile(path, "utf8").catch(() => "");
		const response = await fetch(
			`${viewerUrl}/api/file?path=drawing.jis.json`,
			{
				method: "PUT",
				headers: {
					[SESSION_TOKEN_HEADER]: token,
					[REVISION_HEADER]: calcDocRevision(currentText),
				},
				body: `${JSON.stringify({ version: 1, root })}\n`,
			},
		);
		return response.status;
	};

	it("lists a change made outside before a person's save, ahead of the save", async () => {
		const client = await connect();
		const path = await writeDoc([rect("r1")]);
		const host = await openInHost(client, path);
		await writeDoc([rect("r1", 50)]);

		expect(await putAsViewer(host, path, [rect("r1", 70)])).toBe(200);

		expect((await getChanges(client, path)).changes).toEqual([
			{
				by: "outside",
				changed: [
					{ id: "r1", type: "rect", keys: { x: { before: 0, after: 50 } } },
				],
			},
			{
				by: "viewer",
				changed: [
					{ id: "r1", type: "rect", keys: { x: { before: 50, after: 70 } } },
				],
			},
		]);
	});

	it.each([
		[
			"a file that does not parse",
			async (path: string) => {
				await writeFile(path, "{ not json", "utf8");
			},
		],
		[
			"no file at all",
			async (path: string) => {
				await rm(path);
			},
		],
	])(
		"starts the record over on a person's save over %s",
		async (_label, breakFile) => {
			const client = await connect();
			const path = await writeDoc([rect("r1")]);
			const host = await openInHost(client, path);
			const start = await getChanges(client, path);
			await breakFile(path);

			expect(await putAsViewer(host, path, [rect("r1", 70)])).toBe(200);

			// Nothing is known of what came before the save, so the session's
			// place is in an epoch that is gone, and the save is the new base
			const reply = await getChanges(client, path);
			expect(reply).toEqual({
				position: expect.stringMatching(/^[0-9a-f]{8}-0$/),
				unknown: expect.stringContaining("read the file again"),
			});
			expect(reply.position).not.toBe(start.position);
			expect(await getChanges(client, path)).toEqual({
				position: reply.position,
				changes: [],
			});
		},
	);

	it("lists the edits a merge dropped on the file on display, and only there", async () => {
		const client = await connect();
		const path = await writeDoc([rect("r1")]);
		const otherPath = await writeDoc(
			[rect("r9")],
			join(workspaceRoot, "other.jis.json"),
		);
		// Both files have a record, so a frame naming either could be recorded
		await getChanges(client, otherPath);
		const { viewerUrl, token } = await openInHost(client, path);
		const start = await getChanges(client, path);
		const socket = new WebSocket(
			`${viewerUrl.replace("http", "ws")}/ws?token=${token}`,
		);
		openSockets.push(socket);
		await new Promise<void>((resolve, reject) => {
			socket.once("open", resolve);
			socket.once("error", reject);
		});
		const send = (message: CanvasHostClientMessage): void => {
			socket.send(JSON.stringify(message));
		};

		send({ type: "editsDropped", relPath: "other.jis.json", dropped: "all" });
		send({
			type: "editsDropped",
			relPath: "drawing.jis.json",
			dropped: [{ kind: "object", id: "r1", reason: "changed-on-both" }],
		});

		await expect
			.poll(
				async () => (await getChanges(client, path, start.position)).changes,
			)
			.toEqual([
				{
					by: "viewer",
					dropped: [{ kind: "object", id: "r1", reason: "changed-on-both" }],
				},
			]);
		// Sent ahead of the one recorded, on the same socket, so already handled
		expect((await getChanges(client, otherPath)).changes).toEqual([]);
	});
});
