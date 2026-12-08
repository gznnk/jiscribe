// undo takes back writes from the change log, which keeps a record per file up
// to a cap of files. Reading a file makes a record holding no entry, so past the
// cap those records go before one holding writes: an AI that reads its way
// through a workspace would otherwise push the record of the file it is drawing,
// and with it undo, out of reach.

import { afterAll, beforeAll, expect, it } from "vitest";

import { MAX_CHANGE_LOG_FILES } from "../canvasChangeLog";
import { connectMcpTestClient, type McpTestClient } from "./mcpTestClient";
import {
	createTempCanvasWorkspace,
	type TempCanvasWorkspace,
} from "./tempCanvasWorkspace";

/** One past the cap, so that reads alone would fill it */
const READ_FILE_COUNT = MAX_CHANGE_LOG_FILES + 1;

const emptyDocText = '{"version":1,"root":[]}\n';

let workspace: TempCanvasWorkspace;
let client: McpTestClient;

beforeAll(async () => {
	workspace = await createTempCanvasWorkspace();
	client = await connectMcpTestClient();
});

afterAll(async () => {
	await client.close();
	await workspace.remove();
});

it("keeps a written file's writes to undo however many other files are read", async () => {
	const drawnPath = await workspace.writeText("drawn.jis.json", emptyDocText);
	await client.callTool("add_objects", {
		path: drawnPath,
		objects: [{ type: "rect", x: 0, y: 0 }],
	});

	for (let index = 0; index < READ_FILE_COUNT; index += 1) {
		const readPath = await workspace.writeText(
			`read-${index}.jis.json`,
			emptyDocText,
		);
		const described = await client.callTool("describe_canvas", {
			path: readPath,
		});
		expect(described.text).not.toMatch(/^error:/);
	}

	const undone = await client.callTool("undo", { path: drawnPath });

	expect(undone.text).not.toMatch(/^error:/);
	expect((await workspace.readDoc(drawnPath)).root).toEqual([]);
});
