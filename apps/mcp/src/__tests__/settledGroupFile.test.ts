// A file holding a group of one member opens with that group dissolved and a
// warning. The warning is the file's own, so a write-back adding nothing to it is
// not refused, and the undo history, recorded on the dissolved document the next
// call loads again, still matches the file.

import { afterAll, beforeAll, describe, expect, it } from "vitest";

import type { McpTestClient } from "./mcpTestClient";
import { connectMcpTestClient } from "./mcpTestClient";
import type { TempCanvasWorkspace } from "./tempCanvasWorkspace";
import { createTempCanvasWorkspace } from "./tempCanvasWorkspace";

const member = {
	id: "member",
	type: "rect",
	x: 0,
	y: 0,
	width: 100,
	height: 60,
};
const bystander = {
	id: "bystander",
	type: "rect",
	x: 300,
	y: 0,
	width: 100,
	height: 60,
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

describe("a file holding a group of one member", () => {
	it("takes an unrelated edit, writes the group dissolved, and lets undo take the edit back", async () => {
		const targetPath = await workspace.writeDoc("one-member-group.jis.json", {
			version: 1,
			root: [{ id: "g1", type: "group", children: [member] }, bystander],
		});

		const moved = await client.callTool("set_positions", {
			path: targetPath,
			entries: [{ id: "bystander", x: 500, y: 0 }],
		});

		expect(moved.text).not.toMatch(/^error:/);
		expect((await workspace.readDoc(targetPath)).root).toEqual([
			member,
			{ ...bystander, x: 500 },
		]);

		const undone = await client.callTool("undo", { path: targetPath });

		expect(undone.text).not.toMatch(/^error:/);
		expect((await workspace.readDoc(targetPath)).root).toEqual([
			member,
			bystander,
		]);
	});
});
