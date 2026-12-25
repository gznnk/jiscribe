import { describe, expect, it } from "vitest";

import type { CanvasDoc } from "../../../model/canvas/CanvasDoc";
import { diffCanvasDocs } from "../diffCanvasDocs";

type Json = Record<string, unknown>;

const rect = (id: string, x = 0, extra: Json = {}): Json => ({
	type: "rect",
	id,
	x,
	y: 0,
	...extra,
});

const group = (id: string, children: unknown[], extra: Json = {}): Json => ({
	type: "group",
	id,
	children,
	...extra,
});

const paragraph = (id: string, text: string, extra: Json = {}): Json => ({
	type: "paragraph",
	id,
	text,
	...extra,
});

const doc = (root: unknown, fields: Json = {}): CanvasDoc =>
	({ version: 1, ...fields, root }) as unknown as CanvasDoc;

/** A page document holding these blocks. */
const pageDoc = (blocks: unknown[], extra: Json = {}): CanvasDoc =>
	doc([{ type: "page", id: "page", ...extra, children: blocks }]);

const EMPTY_DIFF = {
	added: [],
	removed: [],
	changed: [],
	moved: [],
	reordered: [],
	fields: [],
};

describe("diffCanvasDocs", () => {
	it("returns every list empty for the same document", () => {
		const root = [rect("a"), group("g", [rect("b")])];

		expect(diffCanvasDocs(doc(root), doc(structuredClone(root)))).toEqual(
			EMPTY_DIFF,
		);
	});

	it("reports nothing when only key order differs", () => {
		expect(
			diffCanvasDocs(
				doc([{ type: "rect", id: "a", x: 1, style: { fill: "red", w: 1 } }], {
					background: "#fff",
				}),
				doc([{ style: { w: 1, fill: "red" }, x: 1, id: "a", type: "rect" }], {
					background: "#fff",
				}),
			),
		).toEqual(EMPTY_DIFF);
	});

	it("lists added objects in the later document's order, with their container and position", () => {
		const added = rect("c");
		const nested = rect("d");
		const diff = diffCanvasDocs(
			doc([rect("a"), group("g", [rect("b")])]),
			doc([rect("a"), added, group("g", [rect("b"), nested])]),
		);

		expect(diff.added).toEqual([
			{ id: "c", object: added, parentId: null, index: 1 },
			{ id: "d", object: nested, parentId: "g", index: 1 },
		]);
		expect(diff.added[0].object).toBe(added);
	});

	it("lists a removed group and every member of it, the group holding its children", () => {
		const removedGroup = group("g", [rect("b"), group("h", [rect("c")])]);
		const diff = diffCanvasDocs(
			doc([rect("a"), removedGroup]),
			doc([rect("a")]),
		);

		expect(diff.removed.map(({ id, parentId, index }) => [id, parentId, index]))
			.toMatchInlineSnapshot(`
			[
			  [
			    "g",
			    null,
			    1,
			  ],
			  [
			    "b",
			    "g",
			    0,
			  ],
			  [
			    "h",
			    "g",
			    1,
			  ],
			  [
			    "c",
			    "h",
			    0,
			  ],
			]
		`);
		expect(diff.removed[0].object).toBe(removedGroup);
	});

	it("names the differing keys in the later document's key order, then the keys only the earlier one has", () => {
		const before = rect("a", 0, { y: 0, gone: true, same: 1 });
		const after = { type: "rect", id: "a", same: 1, extra: 2, x: 5, y: 0 };
		const diff = diffCanvasDocs(doc([before]), doc([after]));

		expect(diff.changed).toEqual([
			{ id: "a", keys: ["extra", "x", "gone"], before, after },
		]);
		expect(diff.changed[0].before).toBe(before);
		expect(diff.changed[0].after).toBe(after);
	});

	it("counts a key holding undefined as absent", () => {
		expect(
			diffCanvasDocs(
				doc([rect("a", 0, { note: undefined })], { background: undefined }),
				doc([rect("a")]),
			),
		).toEqual(EMPTY_DIFF);

		const diff = diffCanvasDocs(
			doc([rect("a", 0, { note: undefined })]),
			doc([rect("a", 0, { note: "n" })]),
		);
		expect(diff.changed.map(({ keys }) => keys)).toEqual([["note"]]);
	});

	it("does not count a group's members moving, coming or going as a change of the group", () => {
		const diff = diffCanvasDocs(
			doc([group("g", [rect("a"), rect("b")]), rect("c")]),
			doc([group("g", [rect("b"), rect("c"), rect("d")])]),
		);

		expect(diff.changed).toEqual([]);
	});

	it("reports an object that is a container on one side only as changed, with children among the keys", () => {
		const diff = diffCanvasDocs(
			doc([rect("a", 0, { children: "x" }), rect("b"), rect("c")]),
			doc([group("a", [rect("b")], { x: 0, y: 0, type: "rect" }), rect("c")]),
		);

		expect(diff.changed.map(({ id, keys }) => [id, keys])).toEqual([
			["a", ["children"]],
		]);
	});

	it("leaves out a non-array children that differs on an object that is a container on neither side", () => {
		expect(
			diffCanvasDocs(
				doc([rect("a", 0, { children: "x" })]),
				doc([rect("a", 0, { children: { y: 1 } })]),
			),
		).toEqual(EMPTY_DIFF);
	});

	it("lists an object that changed container as moved, with its position on each side", () => {
		const diff = diffCanvasDocs(
			doc([rect("a"), group("g", [rect("b"), rect("c")])]),
			doc([group("g", [rect("b")]), rect("a"), rect("c", 9)]),
		);

		expect(diff.moved).toEqual([
			{
				id: "c",
				beforeParentId: "g",
				beforeIndex: 1,
				afterParentId: null,
				afterIndex: 2,
			},
		]);
		expect(diff.changed.map(({ id }) => id)).toEqual(["c"]);
	});

	it("follows objects into nested groups", () => {
		const diff = diffCanvasDocs(
			doc([group("g", [group("h", [rect("a"), rect("b")]), rect("c")])]),
			doc([group("g", [group("h", [rect("b", 3)]), rect("c"), rect("a")])]),
		);

		expect(diff.changed.map(({ id }) => id)).toEqual(["b"]);
		expect(diff.moved).toEqual([
			{
				id: "a",
				beforeParentId: "h",
				beforeIndex: 0,
				afterParentId: "g",
				afterIndex: 2,
			},
		]);
	});

	it("lists a container whose common members were reordered, with all of its member ids on each side", () => {
		const diff = diffCanvasDocs(
			doc([rect("a"), group("g", [rect("b"), rect("c"), rect("d")])]),
			doc([group("g", [rect("e"), rect("c"), rect("b")]), rect("a")]),
		);

		expect(diff.reordered).toEqual([
			{ containerId: null, beforeIds: ["a", "g"], afterIds: ["g", "a"] },
			{
				containerId: "g",
				beforeIds: ["b", "c", "d"],
				afterIds: ["e", "c", "b"],
			},
		]);
	});

	it("does not count members added or removed alone as a reorder", () => {
		const diff = diffCanvasDocs(
			doc([rect("a"), rect("b"), rect("c")]),
			doc([rect("x"), rect("a"), rect("c"), rect("y")]),
		);

		expect(diff.reordered).toEqual([]);
	});

	it("lists differing document fields with their values on each side, root aside", () => {
		const view = { padding: 10 };
		const diff = diffCanvasDocs(
			doc([rect("a")], { background: "#fff", meta: { name: "n" } }),
			doc([rect("b")], { view, background: "#000", meta: { name: "n" } }),
		);

		expect(diff.fields).toEqual([
			{ key: "view", before: undefined, after: view },
			{ key: "background", before: "#fff", after: "#000" },
		]);
		expect(diff.fields[0].after).toBe(view);

		expect(
			diffCanvasDocs(doc([], { background: "#fff" }), doc([])).fields,
		).toEqual([{ key: "background", before: "#fff", after: undefined }]);
	});

	it("skips members that are not objects with a string id, and counts positions without them", () => {
		const diff = diffCanvasDocs(
			doc([rect("a")]),
			doc([null, "x", { id: 1 }, [rect("z")], rect("a"), rect("b")]),
		);

		expect(diff.added.map(({ id, index }) => [id, index])).toEqual([["b", 1]]);
		expect(diff.removed).toEqual([]);
		expect(diff.reordered).toEqual([]);
	});

	it("reads a root that is not an array as empty", () => {
		const diff = diffCanvasDocs(doc({ id: "a" }), doc([rect("a")]));

		expect(diff.added.map(({ id }) => id)).toEqual(["a"]);
		expect(diffCanvasDocs(doc([rect("a")]), doc(undefined)).removed).toEqual([
			expect.objectContaining({ id: "a", index: 0 }),
		]);
	});

	it("reads an id held twice at its last occurrence, listing it once", () => {
		const last = rect("a", 7);
		const diff = diffCanvasDocs(
			doc([rect("b")]),
			doc([rect("a", 1), group("g", [rect("b"), last])]),
		);

		expect(diff.added).toEqual([
			expect.objectContaining({ id: "g" }),
			{ id: "a", object: last, parentId: "g", index: 1 },
		]);
		expect(diff.moved.map(({ id }) => id)).toEqual(["b"]);
	});

	it("takes the last position of an id listed twice in one container, and keeps both in the member ids", () => {
		const diff = diffCanvasDocs(
			doc([rect("a"), rect("b")]),
			doc([rect("a"), rect("b"), rect("a")]),
		);

		expect(diff.reordered).toEqual([
			{ containerId: null, beforeIds: ["a", "b"], afterIds: ["a", "b", "a"] },
		]);
		expect(
			diffCanvasDocs(
				doc([rect("x"), rect("a")]),
				doc([rect("a"), rect("b"), rect("a")]),
			).removed,
		).toEqual([expect.objectContaining({ id: "x", index: 0 })]);
		expect(
			diffCanvasDocs(
				doc([group("g", [rect("a")])]),
				doc([rect("a"), rect("a")]),
			).moved,
		).toEqual([
			{
				id: "a",
				beforeParentId: "g",
				beforeIndex: 0,
				afterParentId: null,
				afterIndex: 1,
			},
		]);
	});

	it("can list one id as both changed and moved", () => {
		const diff = diffCanvasDocs(
			doc([group("g", [rect("a"), rect("b")])]),
			doc([group("g", [rect("b")]), rect("a", 4)]),
		);

		expect(diff.changed.map(({ id }) => id)).toEqual(["a"]);
		expect(diff.moved.map(({ id }) => id)).toEqual(["a"]);
	});
});

describe("diffCanvasDocs on a page document", () => {
	it("tells what became of each paragraph, the page staying out of it", () => {
		const deleted = paragraph("p2", "gone");
		const written = paragraph("p5", "new");
		const diff = diffCanvasDocs(
			pageDoc([
				paragraph("p1", "first"),
				deleted,
				paragraph("p3", "third"),
				paragraph("p4", "fourth"),
			]),
			pageDoc([
				paragraph("p4", "fourth", { kind: "bullet" }),
				paragraph("p1", "first, rewritten"),
				written,
				paragraph("p3", "third"),
			]),
		);

		expect(diff.changed.map(({ id, keys }) => [id, keys])).toEqual([
			["p4", ["kind"]],
			["p1", ["text"]],
		]);
		expect(diff.added).toEqual([
			{ id: "p5", object: written, parentId: "page", index: 2 },
		]);
		expect(diff.removed).toEqual([
			{ id: "p2", object: deleted, parentId: "page", index: 1 },
		]);
		expect(diff.reordered).toEqual([
			{
				containerId: "page",
				beforeIds: ["p1", "p2", "p3", "p4"],
				afterIds: ["p4", "p1", "p5", "p3"],
			},
		]);
		expect(diff.moved).toEqual([]);
		expect(diff.fields).toEqual([]);
	});

	it("lists the page itself for a field of its own alone", () => {
		const blocks = [paragraph("p1", "first")];

		const diff = diffCanvasDocs(
			pageDoc(blocks),
			pageDoc(blocks, { headingNumbers: true }),
		);

		expect(diff.changed.map(({ id, keys }) => [id, keys])).toEqual([
			["page", ["headingNumbers"]],
		]);
	});
});
