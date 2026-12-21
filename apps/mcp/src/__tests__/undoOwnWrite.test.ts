// The undo tool, driven through the MCP protocol: it takes back the calling
// session's own newest write from the change log, off the file as it is now, and
// refuses when someone else has touched since what that write touched. A
// person's or another editor's edit is made by the test writing the file; another
// session is a second server on the same runtime.

import { readFile } from "node:fs/promises";

import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { connectMcpTestClient, type McpTestClient } from "./mcpTestClient";
import {
	createTempCanvasWorkspace,
	type CanvasFileContent,
	type TempCanvasWorkspace,
} from "./tempCanvasWorkspace";
import { MAX_REPORTED_UNDO_BLOCKERS } from "../runtime";
import { createJiscribeMcpRuntime, type JiscribeMcpRuntime } from "../server";

type Json = Record<string, unknown>;

let workspace: TempCanvasWorkspace;
let runtime: JiscribeMcpRuntime;
let openClients: McpTestClient[];
let fileIndex = 0;

beforeEach(async () => {
	workspace = await createTempCanvasWorkspace();
	runtime = createJiscribeMcpRuntime();
	openClients = [];
});

afterEach(async () => {
	for (const client of openClients) {
		await client.close();
	}
	await runtime.close();
	await workspace.remove();
});

/** A session on the test's runtime */
const connect = async (): Promise<McpTestClient> => {
	const client = await connectMcpTestClient({ runtime });
	openClients.push(client);
	return client;
};

const rect = (id: string, x = 0, extra: Json = {}): Json => ({
	type: "rect",
	id,
	x,
	y: 0,
	width: 100,
	height: 60,
	...extra,
});

const group = (id: string, children: Json[]): Json => ({
	type: "group",
	id,
	children,
});

/** Writes a new canvas file and returns its path */
const createFile = (root: Json[]): Promise<string> =>
	workspace.writeDoc(`undo-${fileIndex++}.jis.json`, { version: 1, root });

/** Writes the file the way another editor would */
const editOutside = async (path: string, root: Json[]): Promise<void> => {
	await workspace.writeText(
		path.slice(workspace.dirPath.length + 1),
		`${JSON.stringify({ version: 1, root }, null, "\t")}\n`,
	);
};

/** Calls a tool, failing the test if it answered with an error */
const callOk = async (
	client: McpTestClient,
	name: string,
	args: Json,
): Promise<string> => {
	const result = await client.callTool(name, args);
	expect(result.text).not.toMatch(/^(internal )?error:/);
	return result.text;
};

const findObject = (doc: CanvasFileContent, id: string): Json | undefined => {
	const find = (members: Json[]): Json | undefined => {
		for (const member of members) {
			if (member.id === id) {
				return member;
			}
			if (Array.isArray(member.children)) {
				const found = find(member.children as Json[]);
				if (found !== undefined) {
					return found;
				}
			}
		}
		return undefined;
	};
	return find(doc.root);
};

/** The ids of a document's tree, a container as `[id, [members]]` */
const outline = (doc: CanvasFileContent): unknown => {
	const walk = (members: Json[]): unknown[] =>
		members.map((member) =>
			Array.isArray(member.children)
				? [member.id, walk(member.children as Json[])]
				: member.id,
		);
	return walk(doc.root);
};

describe("undo through the change log", () => {
	it("goes through after a person edited another object, keeping that edit", async () => {
		const client = await connect();
		const path = await createFile([rect("r1"), rect("r2", 200)]);
		await callOk(client, "set_positions", {
			path,
			entries: [{ id: "r1", x: 50, y: 0 }],
		});
		const afterAiWrite = await workspace.readDoc(path);
		await editOutside(path, [
			findObject(afterAiWrite, "r1") as Json,
			{ ...(findObject(afterAiWrite, "r2") as Json), x: 400 },
		]);

		await callOk(client, "undo", { path });

		const undone = await workspace.readDoc(path);
		expect(findObject(undone, "r1")?.x).toBe(0);
		expect(findObject(undone, "r2")?.x).toBe(400);
	});

	it("goes through after a save that only spelled the keys in another order", async () => {
		const client = await connect();
		const path = await createFile([rect("r1")]);
		await callOk(client, "add_objects", {
			path,
			objects: [{ type: "rect", x: 200, y: 0, width: 50, height: 50 }],
		});
		const written = await workspace.readDoc(path);
		await editOutside(
			path,
			written.root.map((object) =>
				Object.fromEntries(Object.entries(object).reverse()),
			),
		);

		await callOk(client, "undo", { path });

		expect(outline(await workspace.readDoc(path))).toEqual(["r1"]);
	});

	it("is refused when a person changed the same object, naming it and who, and writes nothing", async () => {
		const client = await connect();
		const path = await createFile([rect("r1")]);
		await callOk(client, "set_positions", {
			path,
			entries: [{ id: "r1", x: 50, y: 0 }],
		});
		await editOutside(path, [rect("r1", 70)]);
		const textBefore = await readFile(path, "utf8");

		const refused = await client.callTool("undo", { path });

		expect(refused.text).toMatch(/^error: did not undo your last change/);
		expect(refused.text).toContain('- "r1", by another editor or program');
		expect(refused.text).toContain("get_changes");
		expect(await readFile(path, "utf8")).toBe(textBefore);
	});

	it("refuses the whole write when only part of what it changed was touched", async () => {
		const client = await connect();
		const path = await createFile([rect("r1"), rect("r2", 200)]);
		await callOk(client, "set_positions", {
			path,
			entries: [
				{ id: "r1", x: 50, y: 0 },
				{ id: "r2", x: 250, y: 0 },
			],
		});
		await editOutside(path, [rect("r1", 50), rect("r2", 300)]);

		const refused = await client.callTool("undo", { path });

		expect(refused.text).toMatch(/^error: /);
		expect(refused.text).toContain('- "r2", by');
		expect(refused.text).not.toContain('- "r1", by');
		const doc = await workspace.readDoc(path);
		expect(findObject(doc, "r1")?.x).toBe(50);
		expect(findObject(doc, "r2")?.x).toBe(300);
	});

	it("writes each id in its refusal as a JSON string, so a line break in one stays on its line", async () => {
		const client = await connect();
		const forgedId = "r1\n- injected, by the server";
		const path = await createFile([rect(forgedId)]);
		await callOk(client, "set_positions", {
			path,
			entries: [{ id: forgedId, x: 50, y: 0 }],
		});
		await editOutside(path, [rect(forgedId, 70)]);

		const refused = await client.callTool("undo", { path });

		const lines = refused.text.split("\n");
		expect(lines).toContain(
			`- ${JSON.stringify(forgedId)}, by another editor or program`,
		);
		expect(lines.filter((line) => line.startsWith("- "))).toHaveLength(1);
	});

	it("names at most MAX_REPORTED_UNDO_BLOCKERS things, then how many more", async () => {
		const client = await connect();
		const extraCount = 3;
		const ids = Array.from(
			{ length: MAX_REPORTED_UNDO_BLOCKERS + extraCount },
			(_, index) => `r${index}`,
		);
		const path = await createFile(ids.map((id) => rect(id)));
		await callOk(client, "set_positions", {
			path,
			entries: ids.map((id) => ({ id, x: 50, y: 0 })),
		});
		await editOutside(
			path,
			ids.map((id) => rect(id, 70)),
		);

		const refused = await client.callTool("undo", { path });

		const namedLines = refused.text
			.split("\n")
			.filter((line) => /^- ".*", by /.test(line));
		expect(namedLines).toHaveLength(MAX_REPORTED_UNDO_BLOCKERS);
		expect(refused.text.split("\n")).toContain(`- and ${extraCount} more`);
	});

	describe("order", () => {
		it("is refused when a person reordered the container the AI reordered", async () => {
			const client = await connect();
			const path = await createFile([rect("r1"), rect("r2"), rect("r3")]);
			await callOk(client, "reorder_objects", {
				path,
				ids: ["r1"],
				placement: "front",
			});
			await editOutside(path, [rect("r1"), rect("r3"), rect("r2")]);

			const refused = await client.callTool("undo", { path });

			expect(refused.text).toContain(
				"- the order of the top level, by another editor or program",
			);
			expect(outline(await workspace.readDoc(path))).toEqual([
				"r1",
				"r3",
				"r2",
			]);
		});

		it("goes through when the AI only restyled an object whose container a person reordered", async () => {
			const client = await connect();
			const path = await createFile([rect("r1"), rect("r2"), rect("r3")]);
			await callOk(client, "set_style", { path, ids: ["r1"], fill: "#ff0000" });
			const restyled = findObject(await workspace.readDoc(path), "r1") as Json;
			await editOutside(path, [rect("r3"), restyled, rect("r2")]);

			await callOk(client, "undo", { path });

			const undone = await workspace.readDoc(path);
			expect(outline(undone)).toEqual(["r3", "r1", "r2"]);
			expect(findObject(undone, "r1")?.fill).toBeUndefined();
		});

		it("puts back an object the AI deleted from the top level at its index, though a person reordered it since", async () => {
			const client = await connect();
			const path = await createFile([rect("r1"), rect("r2"), rect("r3")]);
			await callOk(client, "delete_objects", { path, ids: ["r2"] });
			await editOutside(path, [rect("r3"), rect("r1")]);

			await callOk(client, "undo", { path });

			expect(outline(await workspace.readDoc(path))).toEqual([
				"r3",
				"r2",
				"r1",
			]);
		});
	});

	describe("a connector that followed a shape", () => {
		const connector = (points: Json[], extra: Json = {}): Json => ({
			type: "connector",
			id: "c1",
			points,
			source: {
				owner: { id: "r1" },
				anchor: { kind: "connectPoint", id: "rightCenter" },
			},
			target: {
				owner: { id: "r2" },
				anchor: { kind: "connectPoint", id: "leftCenter" },
			},
			...extra,
		});
		const route = (y: number): Json[] => [
			{ x: 100, y: 30 },
			{ x: 150, y: 30 },
			{ x: 150, y },
			{ x: 300, y },
		];

		it("does not stand in the way of undoing the AI's restyle of it, the person's route kept", async () => {
			const client = await connect();
			const path = await createFile([
				rect("r1"),
				rect("r2", 300, { y: 100 }),
				connector(route(130)),
			]);
			await callOk(client, "set_style", {
				path,
				ids: ["c1"],
				stroke: "#ff0000",
			});
			const restyled = findObject(await workspace.readDoc(path), "c1") as Json;
			await editOutside(path, [
				rect("r1"),
				rect("r2", 300, { y: 150 }),
				{ ...restyled, points: route(180) },
			]);

			await callOk(client, "undo", { path });

			const undoneConnector = findObject(
				await workspace.readDoc(path),
				"c1",
			) as Json;
			expect(undoneConnector.stroke).toBeUndefined();
			expect(undoneConnector.points).toEqual(route(180));
		});

		it("stands in the way when the AI changed its points", async () => {
			const client = await connect();
			const path = await createFile([
				rect("r1"),
				rect("r2", 300, { y: 100 }),
				connector(route(130)),
			]);
			await callOk(client, "update_connectors", {
				path,
				entries: [{ id: "c1", points: route(140) }],
			});
			await editOutside(path, [
				rect("r1"),
				rect("r2", 300, { y: 150 }),
				{
					...(findObject(await workspace.readDoc(path), "c1") as Json),
					points: route(180),
				},
			]);

			const refused = await client.callTool("undo", { path });

			expect(refused.text).toContain('- "c1", by another editor or program');
		});
	});

	describe("another session", () => {
		it("counts its write as touching, naming it as another session's tool", async () => {
			const client = await connect();
			const otherClient = await connect();
			const path = await createFile([rect("r1")]);
			await callOk(client, "set_positions", {
				path,
				entries: [{ id: "r1", x: 50, y: 0 }],
			});
			await callOk(otherClient, "set_positions", {
				path,
				entries: [{ id: "r1", x: 80, y: 0 }],
			});

			const refused = await client.callTool("undo", { path });

			expect(refused.text).toContain(`- "r1", by another session's tool`);
			expect(findObject(await workspace.readDoc(path), "r1")?.x).toBe(80);
		});

		it("takes back only the calling session's write, not the other's newer one", async () => {
			const client = await connect();
			const otherClient = await connect();
			const path = await createFile([]);
			await callOk(client, "add_objects", {
				path,
				objects: [{ type: "rect", x: 0, y: 0, width: 50, height: 50 }],
			});
			await callOk(otherClient, "add_objects", {
				path,
				objects: [{ type: "ellipse", x: 200, y: 0, width: 50, height: 50 }],
			});

			await callOk(client, "undo", { path });

			expect(outline(await workspace.readDoc(path))).toEqual(["ellipse-1"]);
			expect((await otherClient.callTool("undo", { path })).text).not.toMatch(
				/^error:/,
			);
			expect(outline(await workspace.readDoc(path))).toEqual([]);
		});
	});

	it("steps back one write per call, then has nothing left", async () => {
		const client = await connect();
		const path = await createFile([]);
		await callOk(client, "add_objects", {
			path,
			objects: [{ type: "rect", x: 0, y: 0, width: 50, height: 50 }],
		});
		await callOk(client, "set_positions", {
			path,
			entries: [{ id: "rect-1", x: 100, y: 0 }],
		});

		await callOk(client, "undo", { path });
		expect(findObject(await workspace.readDoc(path), "rect-1")?.x).toBe(0);
		await callOk(client, "undo", { path });
		expect((await workspace.readDoc(path)).root).toEqual([]);

		expect((await client.callTool("undo", { path })).text).toBe(
			"error: nothing of yours left to undo",
		);
	});

	describe("inside a canvas object, which the change log reads as a change to the canvas object", () => {
		const canvasHolding = (members: Json[]): Json => ({
			type: "canvas",
			id: "canvas-1",
			x: 0,
			y: 0,
			width: 400,
			height: 300,
			doc: { version: 1, root: members },
		});

		it("puts the canvas object's whole document back as it was", async () => {
			const client = await connect();
			const path = await createFile([
				canvasHolding([rect("r1"), rect("r2", 200)]),
			]);
			const before = await workspace.readDoc(path);
			await callOk(client, "set_positions", {
				path,
				entries: [{ id: "r1", x: 50, y: 40 }],
			});

			await callOk(client, "undo", { path });

			expect(await workspace.readDoc(path)).toEqual(before);
		});

		it("is refused when a person changed another object inside the same canvas object since", async () => {
			const client = await connect();
			const path = await createFile([
				canvasHolding([rect("r1"), rect("r2", 200)]),
			]);
			await callOk(client, "set_positions", {
				path,
				entries: [{ id: "r1", x: 50, y: 40 }],
			});
			await editOutside(path, [
				canvasHolding([
					rect("r1", 50, { y: 40 }),
					rect("r2", 200, { fill: "#ff0000" }),
				]),
			]);

			const refused = await client.callTool("undo", { path });

			expect(refused.text).toMatch(/^error: /);
			expect(refused.text).toContain('"canvas-1"');
		});
	});

	it("stays refused after the person puts their edit back, the later write still on record", async () => {
		const client = await connect();
		const path = await createFile([rect("r1")]);
		await callOk(client, "set_positions", {
			path,
			entries: [{ id: "r1", x: 50, y: 0 }],
		});
		const written = await workspace.readDoc(path);
		await editOutside(path, [rect("r1", 70)]);
		expect((await client.callTool("undo", { path })).text).toMatch(/^error:/);

		await editOutside(path, written.root);

		const refusedAgain = await client.callTool("undo", { path });
		expect(refusedAgain.text).toContain('- "r1", by another editor or program');
	});

	it("is refused, writing nothing and staying to be tried again, when undoing would add a finding", async () => {
		const client = await connect();
		const path = await createFile([rect("r1")]);
		await callOk(client, "add_objects", {
			path,
			objects: [{ type: "rect", x: 300, y: 0, width: 100, height: 60 }],
		});
		const written = await workspace.readDoc(path);
		// A person connects r1 to the shape the AI added
		await editOutside(path, [
			...written.root,
			{
				type: "connector",
				id: "c1",
				points: [],
				source: {
					owner: { id: "r1" },
					anchor: { kind: "connectPoint", id: "rightCenter" },
				},
				target: {
					owner: { id: "rect-1" },
					anchor: { kind: "connectPoint", id: "leftCenter" },
				},
			},
		]);
		const textBefore = await readFile(path, "utf8");

		const refused = await client.callTool("undo", { path });

		expect(refused.text).toMatch(
			/^error: did not undo your last change, since undoing it would add to what diagnose_canvas reports/,
		);
		expect(refused.text).not.toMatch(/broke|break/);
		expect(await readFile(path, "utf8")).toBe(textBefore);
		const refusedAgain = await client.callTool("undo", { path });
		expect(refusedAgain.text).toMatch(/diagnose_canvas/);
	});

	it("counts the undo's write among the session's own in get_changes", async () => {
		const client = await connect();
		const path = await createFile([]);
		await callOk(client, "get_changes", { path });
		await callOk(client, "add_objects", {
			path,
			objects: [{ type: "rect", x: 0, y: 0, width: 50, height: 50 }],
		});
		await callOk(client, "undo", { path });

		const reply = JSON.parse(await callOk(client, "get_changes", { path })) as {
			changes: unknown[];
			ownWrites?: number;
		};

		expect(reply.changes).toEqual([]);
		expect(reply.ownWrites).toBe(2);
	});

	it("leaves what the change log holds as it was, so get_changes reads a range again the same", async () => {
		const client = await connect();
		const reader = await connect();
		const path = await createFile([
			rect("r1"),
			group("g", [rect("r2", 200), rect("r3", 400)]),
		]);
		const { position: start } = JSON.parse(
			await callOk(reader, "get_changes", { path }),
		) as { position: string };
		await callOk(client, "set_style", { path, ids: ["r1"], fill: "#ff0000" });
		await callOk(client, "delete_objects", { path, ids: ["g"] });
		await callOk(client, "set_positions", {
			path,
			entries: [{ id: "r1", x: 30, y: 0 }],
		});
		const readBefore = JSON.parse(
			await callOk(reader, "get_changes", { path, since: start }),
		) as { changes: unknown[] };

		await callOk(client, "undo", { path });
		await callOk(client, "undo", { path });
		await callOk(client, "undo", { path });

		const readAfter = JSON.parse(
			await callOk(reader, "get_changes", { path, since: start }),
		) as { changes: unknown[] };
		expect(readAfter.changes.slice(0, 3)).toEqual(readBefore.changes);
		expect(outline(await workspace.readDoc(path))).toEqual([
			"r1",
			["g", ["r2", "r3"]],
		]);
	});

	describe("containers", () => {
		it("is refused when a person put a member into, took one out of or reordered a group the AI made", async () => {
			const cases: { groupedIds: string[]; laterRoot: Json[] }[] = [
				{
					groupedIds: ["r1", "r2"],
					laterRoot: [group("group-1", [rect("r1"), rect("r2"), rect("r3")])],
				},
				{
					groupedIds: ["r1", "r2", "r3"],
					laterRoot: [group("group-1", [rect("r1"), rect("r2")]), rect("r3")],
				},
				{
					groupedIds: ["r1", "r2"],
					laterRoot: [group("group-1", [rect("r2"), rect("r1")]), rect("r3")],
				},
			];
			for (const { groupedIds, laterRoot } of cases) {
				const client = await connect();
				const path = await createFile([rect("r1"), rect("r2"), rect("r3")]);
				await callOk(client, "group_objects", { path, ids: groupedIds });
				await editOutside(path, laterRoot);

				const refused = await client.callTool("undo", { path });

				expect(refused.text).toContain(
					'- "group-1", by another editor or program',
				);
				expect(outline(await workspace.readDoc(path))).toEqual(
					outline({ version: 1, root: laterRoot }),
				);
			}
		});

		it("is refused when a person removed the group the AI took an object out of", async () => {
			const client = await connect();
			const path = await createFile([
				group("g", [rect("r1"), rect("r2", 200), rect("r3", 400)]),
			]);
			await callOk(client, "remove_from_group", { path, ids: ["r1"] });
			await editOutside(path, [rect("r2", 200), rect("r3", 400), rect("r1")]);

			const refused = await client.callTool("undo", { path });

			expect(refused.text).toContain('- "g", by another editor or program');
		});

		it("is refused when a person dissolved the group the AI reordered", async () => {
			const client = await connect();
			const path = await createFile([
				group("g", [rect("r1"), rect("r2", 200), rect("r3", 400)]),
			]);
			await callOk(client, "reorder_objects", {
				path,
				ids: ["r1"],
				placement: "front",
			});
			await editOutside(path, [rect("r2", 200), rect("r3", 400), rect("r1")]);

			const refused = await client.callTool("undo", { path });

			expect(refused.text).toContain('- "g", by another editor or program');
		});
	});
});
