// A file holding a flow whose children sit wherever the file put them opens with
// the flow laid out, without the load writing the file. A write lands the laid-out
// document, and undo, recorded against the laid-out document the next call loads
// again, is not refused: it brings back the laid-out document the write started
// from, not the bytes the file first held.

import { readFile } from "node:fs/promises";

import { afterAll, beforeAll, describe, expect, it } from "vitest";

import type { McpTestClient } from "./mcpTestClient";
import { connectMcpTestClient } from "./mcpTestClient";
import type { TempCanvasWorkspace } from "./tempCanvasWorkspace";
import { createTempCanvasWorkspace } from "./tempCanvasWorkspace";

const flowDoc = {
	version: 1,
	root: [
		{
			id: "flow-1",
			type: "flow",
			x: 40,
			y: 30,
			width: 400,
			children: [
				{ id: "para", type: "text", x: 999, y: 999.37, text: "Short." },
				{
					id: "box",
					type: "figure",
					x: 5000,
					y: -12.345,
					width: 100,
					height: 60,
					children: [
						{ id: "held", type: "rect", x: 5010, y: 0, width: 40, height: 40 },
					],
				},
			],
		},
	],
};

let client: McpTestClient;
let workspace: TempCanvasWorkspace;

beforeAll(async () => {
	client = await connectMcpTestClient();
	workspace = await createTempCanvasWorkspace();
});

afterAll(async () => {
	await client.close();
	await workspace.remove();
});

/** The object get_object reports, parsed from its result. */
const readObject = async (
	path: string,
	id: string,
): Promise<Record<string, unknown>> => {
	const result = await client.callTool("get_object", { path, id });
	return JSON.parse(result.text.slice(result.text.indexOf("\n") + 1)) as Record<
		string,
		unknown
	>;
};

describe("a file holding a flow its children are not laid out in", () => {
	it("reads laid out, writes laid out, and undoes back to the laid-out document", async () => {
		const targetPath = await workspace.writeDoc("flow.jis.json", flowDoc);
		const originalText = await readFile(targetPath, "utf8");

		const laidOutText = await readObject(targetPath, "para");
		const laidOutBox = await readObject(targetPath, "box");

		expect(laidOutText).toMatchObject({
			x: 64,
			y: 54,
			width: 352,
			textLayout: "block",
		});
		// At the inner left, across the room inside, below the text and the gap
		expect(laidOutBox).toMatchObject({ x: 64, width: 352 });
		expect(laidOutBox.y).toBeGreaterThan(54);
		expect(await readFile(targetPath, "utf8")).toBe(originalText);

		const retexted = await client.callTool("set_texts", {
			path: targetPath,
			entries: [
				{
					id: "para",
					text: "A paragraph long enough to wrap onto several lines at the width the flow gives it, pushing the box below it further down.",
				},
			],
		});

		expect(retexted.text).not.toMatch(/^error:/);
		const [writtenFlow] = (await workspace.readDoc(targetPath)).root as {
			children: { id: string; y: number }[];
		}[];
		expect(writtenFlow.children[1].y).toBeGreaterThan(laidOutBox.y as number);

		const undone = await client.callTool("undo", { path: targetPath });

		expect(undone.text).not.toMatch(/^error:/);
		const [restoredFlow] = (await workspace.readDoc(targetPath)).root as {
			children: Record<string, unknown>[];
		}[];
		expect(restoredFlow.children).toEqual([laidOutText, laidOutBox]);
		expect(await readFile(targetPath, "utf8")).not.toBe(originalText);
	});
});

describe("the flow tools on a file", () => {
	const writes: [string, Record<string, unknown>][] = [
		["add_objects", { objects: [{ type: "flow", x: 0, y: 600, width: 300 }] }],
		[
			"add_objects",
			{
				objects: [
					{ type: "text", text: "Lead.", flow: { flowId: "flow-1", index: 0 } },
				],
			},
		],
		["place_in_flow", { flowId: "flow-1", ids: ["note"], index: 1 }],
		["remove_from_flow", { ids: ["para"] }],
		["place_in_figure", { figureId: "box", ids: ["outside"] }],
		["remove_from_figure", { ids: ["held"] }],
	];

	it.each(writes)(
		"%s writes, and undo brings back the laid-out document it started from",
		async (toolName, args) => {
			const targetPath = await workspace.writeDoc(`${toolName}.jis.json`, {
				...flowDoc,
				root: [
					...flowDoc.root,
					{ id: "outside", type: "rect", x: 600, y: 0, width: 50, height: 50 },
					{ id: "note", type: "text", x: 600, y: 100, text: "Note." },
				],
			});
			// A read lays the file out without writing it, so a first write puts the
			// laid-out document on disk to start from.
			await client.callTool("set_background", {
				path: targetPath,
				color: "#ffffff",
			});
			const startText = await readFile(targetPath, "utf8");

			const written = await client.callTool(toolName, {
				path: targetPath,
				...args,
			});
			expect(written.text).not.toMatch(/^error:/);
			expect(await readFile(targetPath, "utf8")).not.toBe(startText);

			const undone = await client.callTool("undo", { path: targetPath });

			expect(undone.text).toBe("undid your last change");
			expect(await readFile(targetPath, "utf8")).toBe(startText);
		},
	);
});
