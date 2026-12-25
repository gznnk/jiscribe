// A page document (a file of text paragraphs instead of a drawing) driven through
// the MCP protocol: what each of this server's own tools does on one, and that the
// record of changes and undo work paragraph by paragraph. The tools of ai-tools have
// their table in doc-tools (pageDocumentTools.test.ts); an image carrying a page
// document is in drawImageFile.test.ts. No browser is opened.

import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { isCanvasHandleTool } from "@jiscribe/ai-tools";
import {
	afterAll,
	afterEach,
	beforeAll,
	beforeEach,
	describe,
	expect,
	it,
} from "vitest";

import { connectMcpTestClient, type McpTestClient } from "./mcpTestClient";
import {
	createTempCanvasWorkspace,
	type TempCanvasWorkspace,
} from "./tempCanvasWorkspace";
import { VIEWER_STUB_HTML } from "./viewerStubHtml";
import { canvasToolSet } from "../canvasDefinitions";

type Json = Record<string, unknown>;

const FILE_NAME = "page.jis.json";

const paragraph = (id: string, text: string, extra: Json = {}): Json => ({
	id,
	type: "paragraph",
	text,
	...extra,
});

/** The page `body` holding `blocks` */
const pageOf = (blocks: Json[]): Json => ({
	id: "body",
	type: "page",
	children: blocks,
});

const START_BLOCKS: Json[] = [
	paragraph("p1", "はじめに", { kind: "heading1" }),
	paragraph("p2", "本文"),
	paragraph("p3", "おわりに"),
];

let viewerRoot: string;
let workspace: TempCanvasWorkspace;
let client: McpTestClient;
let filePath: string;
const previousEnv: Record<string, string | undefined> = {};

/** Writes the file the way another editor would */
const writeBlocks = (blocks: Json[]): Promise<string> =>
	workspace.writeDoc(FILE_NAME, { version: 1, root: [pageOf(blocks)] });

/** The paragraphs the file holds now */
const readBlocks = async (): Promise<Json[]> =>
	(await workspace.readDoc(filePath)).root[0].children as Json[];

/** Calls a tool, failing the test if it answered with an error */
const callOk = async (name: string, args: Json): Promise<string> => {
	const { text } = await client.callTool(name, { path: filePath, ...args });
	expect(text).not.toMatch(/^(internal )?error:/);
	return text;
};

beforeAll(async () => {
	viewerRoot = await mkdtemp(join(tmpdir(), "jiscribe-mcp-viewer-"));
	await writeFile(join(viewerRoot, "index.html"), VIEWER_STUB_HTML, "utf8");
	for (const name of ["JISCRIBE_MCP_VIEWER_ROOT", "JISCRIBE_MCP_NO_OPEN"]) {
		previousEnv[name] = process.env[name];
	}
	process.env.JISCRIBE_MCP_VIEWER_ROOT = viewerRoot;
	process.env.JISCRIBE_MCP_NO_OPEN = "1";
});

beforeEach(async () => {
	workspace = await createTempCanvasWorkspace();
	client = await connectMcpTestClient();
	filePath = await writeBlocks(START_BLOCKS);
});

afterEach(async () => {
	await client.callTool("close_canvas", {});
	await client.close();
	await workspace.remove();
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

describe("this server's own tools on a page document", () => {
	/**
	 * Every tool this server adds to those of ai-tools, with what it does while a page
	 * document is on display: its work, or a refusal. `answer` is what an AI reads
	 */
	const behaviourByOwnTool: Readonly<
		Record<
			string,
			{
				behaviour: "usable" | "refused";
				calcArgs: () => Json;
				answer: string | RegExp;
			}
		>
	> = {
		read_drawing_guide: {
			behaviour: "usable",
			calcArgs: () => ({ guide: "drawing" }),
			answer: /not a drawing but a document of text/,
		},
		open_canvas: {
			behaviour: "usable",
			calcArgs: () => ({ path: filePath }),
			answer: /^opened page\.jis\.json — viewer: http/,
		},
		close_canvas: {
			behaviour: "usable",
			calcArgs: () => ({}),
			answer: "no viewer window was open; stopped the local server",
		},
		diagnose_canvas: {
			behaviour: "usable",
			calcArgs: () => ({ path: filePath }),
			answer: "valid: true",
		},
		get_changes: {
			behaviour: "usable",
			calcArgs: () => ({ path: filePath }),
			answer: /^\{"position":"[^"]+","changes":\[\]\}$/,
		},
		measure_text: {
			behaviour: "refused",
			calcArgs: () => ({
				text: "本文",
				shape: "paragraph",
				width: 240,
				fontSize: 16,
			}),
			answer:
				"error: a paragraph has no box to measure against: there is nothing to measure in a page document, whose text wraps to the page and makes it longer",
		},
		add_ellipses: {
			behaviour: "refused",
			calcArgs: () => ({ path: filePath, entries: [{ cx: 0, cy: 0 }] }),
			// It adds through add_objects, whose refusal this is
			answer:
				"error: a page document has no coordinates: add_objects works on a canvas only",
		},
		export_image: {
			behaviour: "refused",
			calcArgs: () => ({ output: join(workspace.dirPath, "out.jis.png") }),
			answer:
				"error: failed to draw the image: a page document cannot be drawn as a picture yet",
		},
	};

	it("are all in the table", async () => {
		const aiToolNames = new Set(
			canvasToolSet.descriptors.map((descriptor) =>
				descriptor.name === "measure_text" && isCanvasHandleTool(descriptor)
					? "measure_rendered_text"
					: descriptor.name,
			),
		);
		const ownToolNames = (await client.listToolNames()).filter(
			(name) => !aiToolNames.has(name),
		);

		expect(Object.keys(behaviourByOwnTool)).toEqual(ownToolNames);
	});

	it.each(Object.entries(behaviourByOwnTool))(
		"%s answers as the table says, and leaves the file as it is",
		async (name, { behaviour, calcArgs, answer }) => {
			await client.callTool("open_canvas", { path: filePath });
			const before = await readFile(filePath, "utf8");

			const { text, isError } = await client.callTool(name, calcArgs());

			expect(isError).toBe(false);
			expect(text.startsWith("error: ")).toBe(behaviour === "refused");
			if (typeof answer === "string") {
				expect(text).toBe(answer);
			} else {
				expect(text).toMatch(answer);
			}
			expect(await readFile(filePath, "utf8")).toBe(before);
		},
	);
});

describe("get_changes on a page document", () => {
	it("lists what another writer did paragraph by paragraph, not as a change of the page", async () => {
		await callOk("get_changes", {});
		await writeBlocks([
			paragraph("p3", "おわりに"),
			paragraph("p1", "はじめに", { kind: "title" }),
			paragraph("p4", "追伸"),
		]);

		const report = JSON.parse(await callOk("get_changes", {})) as Json;

		expect(report.changes).toEqual([
			{
				by: "outside",
				added: [{ id: "p4", type: "paragraph", parentId: "body" }],
				removed: [{ id: "p2", type: "paragraph" }],
				changed: [
					{
						id: "p1",
						type: "paragraph",
						keys: { kind: { before: "heading1", after: "title" } },
					},
				],
				reordered: ["body"],
			},
		]);
	});
});

describe("undo on a page document", () => {
	it("takes back a write to one paragraph and keeps what a person did to another since", async () => {
		await callOk("set_texts", { entries: [{ id: "p2", text: "AI の本文" }] });
		await writeBlocks([
			paragraph("p1", "人の見出し", { kind: "heading1" }),
			paragraph("p2", "AI の本文"),
			paragraph("p3", "おわりに"),
			paragraph("p4", "人の追伸"),
		]);

		await callOk("undo", {});

		expect(await readBlocks()).toEqual([
			paragraph("p1", "人の見出し", { kind: "heading1" }),
			paragraph("p2", "本文"),
			paragraph("p3", "おわりに"),
			paragraph("p4", "人の追伸"),
		]);
	});

	it("puts a paragraph it deleted back between the ones it stood between", async () => {
		await callOk("delete_objects", { ids: ["p2"] });
		expect((await readBlocks()).map(({ id }) => id)).toEqual(["p1", "p3"]);

		await callOk("undo", {});

		expect(await readBlocks()).toEqual(START_BLOCKS);
	});

	it("is refused, writing nothing, when a person changed the same paragraph since, naming it", async () => {
		await callOk("set_texts", { entries: [{ id: "p2", text: "AI の本文" }] });
		await writeBlocks([
			START_BLOCKS[0],
			paragraph("p2", "人の本文"),
			START_BLOCKS[2],
		]);
		const before = await readFile(filePath, "utf8");

		const { text } = await client.callTool("undo", { path: filePath });

		expect(text).toMatch(/^error: did not undo your last change/);
		expect(text).toContain('- "p2", by another editor or program');
		expect(await readFile(filePath, "utf8")).toBe(before);
	});

	it("is refused when a person moved the paragraphs it had moved, naming the page", async () => {
		await callOk("reorder_objects", { ids: ["p1"], placement: "front" });
		await writeBlocks([START_BLOCKS[0], START_BLOCKS[2], START_BLOCKS[1]]);
		const before = await readFile(filePath, "utf8");

		const { text } = await client.callTool("undo", { path: filePath });

		expect(text).toMatch(/^error: did not undo your last change/);
		expect(text).toContain(
			'- the order of "body", by another editor or program',
		);
		expect(await readFile(filePath, "utf8")).toBe(before);
	});
});
