import type { CanvasDoc } from "@jiscribe/canvas";
import { describe, expect, it } from "vitest";

import type { CanvasMergeConflict } from "../shared/canvasMergeConflict";
import { mergeCanvasDocs } from "../viewer/mergeCanvasDocs";

type Json = Record<string, unknown>;

const rect = (id: string, x = 0, extra: Json = {}): Json => ({
	type: "rect",
	id,
	x,
	y: 0,
	width: 10,
	height: 10,
	...extra,
});

const group = (id: string, children: Json[], extra: Json = {}): Json => ({
	type: "group",
	id,
	children,
	...extra,
});

const connector = (id: string, fromId: string, toId: string): Json => ({
	type: "connector",
	id,
	source: { owner: { id: fromId }, anchor: { kind: "center" } },
	target: { owner: { id: toId }, anchor: { kind: "center" } },
});

const canvasObject = (
	id: string,
	root: Json[],
	{ x = 0, fields = {} }: { x?: number; fields?: Json } = {},
): Json => ({
	type: "canvas",
	id,
	x,
	y: 0,
	width: 100,
	height: 100,
	doc: { version: 1, ...fields, root },
});

const doc = (root: Json[], fields: Json = {}): CanvasDoc =>
	({ version: 1, ...fields, root }) as unknown as CanvasDoc;

/** A paragraph whose text is its own id until an edit gives it another */
const paragraph = (id: string, text = id): Json => ({
	id,
	type: "paragraph",
	text,
});

/** A block of a type this build does not know */
const unknownBlock = (id: string): Json => ({ id, type: "hexagram", text: id });

const pageDoc = (blocks: Json[], pageFields: Json = {}): CanvasDoc =>
	doc([{ id: "body", type: "page", ...pageFields, children: blocks }]);

/** The blocks of a merged page document, checked to hold the page alone */
const blocksOf = (merged: CanvasDoc): Json[] => {
	expect(merged.root).toHaveLength(1);
	const page = merged.root[0] as unknown as Json;
	expect(page.type).toBe("page");
	return page.children as Json[];
};

/** The ids of a merged doc as a tree, `[id, [child ids…]]` for a group */
const shapeOf = (merged: CanvasDoc): unknown[] => {
	const walk = (members: unknown[]): unknown[] =>
		members.map((member) => {
			const { id, children } = member as { id: string; children?: unknown[] };
			return children === undefined ? id : [id, walk(children)];
		});
	return walk(merged.root);
};

const objectOf = (merged: CanvasDoc, id: string): Json | undefined => {
	const find = (members: unknown[]): Json | undefined => {
		for (const member of members as Json[]) {
			if (member.id === id) {
				return member;
			}
			if (Array.isArray(member.children)) {
				const found = find(member.children);
				if (found !== undefined) {
					return found;
				}
			}
		}
		return undefined;
	};
	return find(merged.root);
};

const merge = (base: CanvasDoc, mine: CanvasDoc, theirs: CanvasDoc) =>
	mergeCanvasDocs({ base, mine, theirs });

describe("mergeCanvasDocs", () => {
	it("returns theirs as it is when mine holds no edits", () => {
		const base = doc([rect("a"), rect("b")]);
		const theirs = doc([rect("a", 50), rect("b")]);
		const result = merge(base, doc([rect("a"), rect("b")]), theirs);
		expect(result.doc).toBe(theirs);
		expect(result.conflicts).toEqual([]);
	});

	it("counts mine as holding no edits when only its key order differs", () => {
		const base = doc([rect("a")]);
		const theirs = doc([rect("a", 50)]);
		const reordered = doc([
			{ id: "a", height: 10, width: 10, y: 0, x: 0, type: "rect" },
		]);
		expect(merge(base, reordered, theirs).doc).toBe(theirs);
	});

	it("returns mine as it is when theirs is base", () => {
		const base = doc([rect("a")]);
		const mine = doc([rect("a", 50)]);
		const result = merge(base, mine, doc([rect("a")]));
		expect(result.doc).toBe(mine);
		expect(result.conflicts).toEqual([]);
	});

	it("keeps an edit from each side to different objects", () => {
		const base = doc([rect("a"), rect("b")]);
		const result = merge(
			base,
			doc([rect("a", 50), rect("b")]),
			doc([rect("a"), rect("b", 70)]),
		);
		expect(result.doc.root).toEqual([rect("a", 50), rect("b", 70)]);
		expect(result.conflicts).toEqual([]);
	});

	it("takes an object both sides changed the same way once, without a conflict", () => {
		const base = doc([rect("a")]);
		const result = merge(
			base,
			doc([rect("a", 50)]),
			doc([rect("a", 50), rect("t")]),
		);
		expect(result.doc.root).toEqual([rect("a", 50), rect("t")]);
		expect(result.conflicts).toEqual([]);
	});

	it("lets theirs win an object both sides changed differently, and names it", () => {
		const base = doc([rect("a"), rect("b")]);
		const result = merge(
			base,
			doc([rect("a", 50), rect("b", 5)]),
			doc([rect("a", 70), rect("b")]),
		);
		expect(result.doc.root).toEqual([rect("a", 70), rect("b", 5)]);
		expect(result.conflicts).toEqual<CanvasMergeConflict[]>([
			{ kind: "object", id: "a", reason: "changed-on-both" },
		]);
	});

	it("treats changes to different fields of one object as a conflict", () => {
		const base = doc([rect("a")]);
		const result = merge(
			base,
			doc([rect("a", 50)]),
			doc([rect("a", 0, { fill: "#f00" })]),
		);
		expect(result.doc.root).toEqual([rect("a", 0, { fill: "#f00" })]);
		expect(result.conflicts).toEqual([
			{ kind: "object", id: "a", reason: "changed-on-both" },
		]);
	});

	it("keeps an object mine deleted when theirs changed it", () => {
		const base = doc([rect("a"), rect("b")]);
		const result = merge(
			base,
			doc([rect("b")]),
			doc([rect("a", 70), rect("b")]),
		);
		expect(result.doc.root).toEqual([rect("a", 70), rect("b")]);
		expect(result.conflicts).toEqual([
			{ kind: "object", id: "a", reason: "deleted-here" },
		]);
	});

	it("drops an object theirs deleted even when mine changed it", () => {
		const base = doc([rect("a"), rect("b")]);
		const result = merge(
			base,
			doc([rect("a", 50), rect("b")]),
			doc([rect("b")]),
		);
		expect(result.doc.root).toEqual([rect("b")]);
		expect(result.conflicts).toEqual([
			{ kind: "object", id: "a", reason: "deleted-there" },
		]);
	});

	it("deletes quietly what one side deleted and the other left alone", () => {
		const base = doc([rect("a"), rect("b"), rect("c")]);
		const result = merge(
			base,
			doc([rect("b"), rect("c")]),
			doc([rect("a"), rect("b")]),
		);
		expect(shapeOf(result.doc)).toEqual(["b"]);
		expect(result.conflicts).toEqual([]);
	});

	it("keeps objects both sides added under distinct ids, each next to its neighbours", () => {
		const base = doc([rect("a"), rect("b")]);
		const result = merge(
			base,
			doc([rect("a"), rect("m"), rect("b")]),
			doc([rect("a"), rect("b"), rect("t")]),
		);
		expect(shapeOf(result.doc)).toEqual(["a", "m", "b", "t"]);
		expect(result.conflicts).toEqual([]);
	});

	it("lets theirs win an id both sides added with different contents", () => {
		const base = doc([rect("a")]);
		const result = merge(
			base,
			doc([rect("a"), rect("n", 1)]),
			doc([rect("a"), rect("n", 2)]),
		);
		expect(result.doc.root).toEqual([rect("a"), rect("n", 2)]);
		expect(result.conflicts).toEqual([
			{ kind: "object", id: "n", reason: "changed-on-both" },
		]);
	});

	it("merges objects inside a group by id", () => {
		const base = doc([group("g", [rect("a"), rect("b")])]);
		const result = merge(
			base,
			doc([group("g", [rect("a", 50), rect("b")])]),
			doc([group("g", [rect("a"), rect("b", 70)])]),
		);
		expect(result.doc.root).toEqual([
			group("g", [rect("a", 50), rect("b", 70)]),
		]);
		expect(result.conflicts).toEqual([]);
	});

	it("keeps a move into a group made on one side alongside an edit on the other", () => {
		const base = doc([group("g", [rect("a"), rect("b")]), rect("c")]);
		const result = merge(
			base,
			doc([group("g", [rect("a"), rect("b"), rect("c")])]),
			doc([group("g", [rect("a"), rect("b")]), rect("c", 70)]),
		);
		expect(result.doc.root).toEqual([
			group("g", [rect("a"), rect("b"), rect("c", 70)]),
		]);
		expect(result.conflicts).toEqual([]);
	});

	it("keeps a group made on one side while the other edits one of its members", () => {
		const base = doc([rect("a"), rect("b"), rect("c")]);
		const result = merge(
			base,
			doc([group("g", [rect("a"), rect("b")]), rect("c")]),
			doc([rect("a", 70), rect("b"), rect("c")]),
		);
		expect(result.doc.root).toEqual([
			group("g", [rect("a", 70), rect("b")]),
			rect("c"),
		]);
		expect(result.conflicts).toEqual([]);
	});

	it("lets theirs win an object both sides moved into different groups", () => {
		const base = doc([
			group("g", [rect("x"), rect("y")]),
			group("h", [rect("z"), rect("w")]),
			rect("a"),
		]);
		const result = merge(
			base,
			doc([
				group("g", [rect("x"), rect("y"), rect("a")]),
				group("h", [rect("z"), rect("w")]),
			]),
			doc([
				group("g", [rect("x"), rect("y")]),
				group("h", [rect("z"), rect("w"), rect("a")]),
			]),
		);
		expect(shapeOf(result.doc)).toEqual([
			["g", ["x", "y"]],
			["h", ["z", "w", "a"]],
		]);
		expect(result.conflicts).toEqual([{ kind: "placement", id: "a" }]);
	});

	it("puts the members of a group dissolved on one side where the group was", () => {
		const base = doc([
			rect("a"),
			group("g", [rect("b"), rect("c")]),
			rect("d"),
		]);
		const result = merge(
			base,
			doc([rect("a"), rect("b"), rect("c"), rect("d")]),
			doc([rect("a"), group("g", [rect("b", 70), rect("c")]), rect("d")]),
		);
		expect(result.doc.root).toEqual([
			rect("a"),
			rect("b", 70),
			rect("c"),
			rect("d"),
		]);
		expect(result.conflicts).toEqual([]);
	});

	it("puts an object theirs changed back where its deleted group was", () => {
		const base = doc([
			rect("a"),
			group("g", [rect("b"), rect("c")]),
			rect("d"),
		]);
		const result = merge(
			base,
			doc([rect("a"), rect("d")]),
			doc([rect("a"), group("g", [rect("b", 70), rect("c")]), rect("d")]),
		);
		expect(result.doc.root).toEqual([rect("a"), rect("b", 70), rect("d")]);
		expect(result.conflicts).toEqual([
			{ kind: "object", id: "b", reason: "deleted-here" },
		]);
	});

	it("keeps an unknown type's empty members, whose rules it does not know", () => {
		const futureGroup: Json = { type: "hexagram", id: "u", children: [] };
		const base = doc([rect("a"), rect("b"), futureGroup]);
		const result = merge(
			base,
			doc([rect("a", 50), rect("b"), futureGroup]),
			doc([rect("a"), rect("b", 70), futureGroup]),
		);
		expect(result.doc.root).toEqual([
			rect("a", 50),
			rect("b", 70),
			futureGroup,
		]);
	});

	it("drops a group left without members", () => {
		const base = doc([group("g", [rect("a"), rect("b")])]);
		const result = merge(
			base,
			doc([group("g", [rect("b")]), rect("a")]),
			doc([group("g", [rect("a")]), rect("b")]),
		);
		// Each side moved one member out, onto the top of the root
		expect(shapeOf(result.doc)).toEqual(["b", "a"]);
	});

	it("breaks a loop of two groups each moved into the other, the file's way", () => {
		const base = doc([
			group("g", [rect("a"), rect("b")]),
			group("h", [rect("c"), rect("d")]),
		]);
		const result = merge(
			base,
			doc([
				group("h", [rect("c"), rect("d"), group("g", [rect("a"), rect("b")])]),
			]),
			doc([
				group("g", [rect("a"), rect("b"), group("h", [rect("c"), rect("d")])]),
			]),
		);
		expect(shapeOf(result.doc)).toEqual([["g", ["a", "b", ["h", ["c", "d"]]]]]);
		expect(result.conflicts).toEqual([{ kind: "placement", id: "g" }]);
	});

	it("names a group both sides added when its containers close a loop", () => {
		const base = doc([group("a", [rect("b")])]);
		const result = merge(
			base,
			doc([group("x", [group("a", [rect("b")])])]),
			doc([group("a", [rect("b"), group("x", [rect("c")])])]),
		);
		expect(shapeOf(result.doc)).toEqual([["a", ["b", ["x", ["c"]]]]]);
		expect(result.conflicts).toEqual([
			{ kind: "placement", id: "a" },
			{ kind: "placement", id: "x" },
		]);
	});

	it("keeps a reorder made on one side while the other adds", () => {
		const base = doc([rect("a"), rect("b"), rect("c")]);
		const result = merge(
			base,
			doc([rect("c"), rect("a"), rect("b")]),
			doc([rect("a"), rect("b"), rect("c"), rect("t")]),
		);
		expect(shapeOf(result.doc)).toEqual(["c", "a", "b", "t"]);
		expect(result.conflicts).toEqual([]);
	});

	it("keeps theirs' reorder while mine edits a member", () => {
		const base = doc([rect("a"), rect("b"), rect("c")]);
		const result = merge(
			base,
			doc([rect("a", 50), rect("b"), rect("c")]),
			doc([rect("c"), rect("a"), rect("b")]),
		);
		expect(result.doc.root).toEqual([rect("c"), rect("a", 50), rect("b")]);
		expect(result.conflicts).toEqual([]);
	});

	it("lets theirs win when both sides reordered the same members differently", () => {
		const base = doc([rect("a"), rect("b"), rect("c")]);
		const result = merge(
			base,
			doc([rect("c"), rect("a"), rect("b")]),
			doc([rect("b"), rect("a"), rect("c")]),
		);
		expect(shapeOf(result.doc)).toEqual(["b", "a", "c"]);
		expect(result.conflicts).toEqual([{ kind: "order", id: null }]);
	});

	it("keeps a connector added on one side to objects both sides kept", () => {
		const base = doc([rect("a"), rect("b")]);
		const result = merge(
			base,
			doc([rect("a"), rect("b"), connector("c1", "a", "b")]),
			doc([rect("a"), rect("b", 70)]),
		);
		expect(result.doc.root).toEqual([
			rect("a"),
			rect("b", 70),
			connector("c1", "a", "b"),
		]);
	});

	it("merges the document's own fields per key", () => {
		const base = doc([rect("a")], {
			background: "#fff",
			view: { open: "fit" },
		});
		const result = merge(
			base,
			doc([rect("a")], { background: "#000", view: { open: "fit" } }),
			doc([rect("a", 70)], { background: "#fff", view: { open: "fit-width" } }),
		);
		expect(result.doc).toEqual(
			doc([rect("a", 70)], { background: "#000", view: { open: "fit-width" } }),
		);
		expect(result.conflicts).toEqual([]);
	});

	it("lets theirs win a document field both sides set differently", () => {
		const base = doc([rect("a")], { background: "#fff" });
		const result = merge(
			base,
			doc([rect("a", 50)], { background: "#000" }),
			doc([rect("a")], { background: "#f00" }),
		);
		expect(result.doc).toEqual(doc([rect("a", 50)], { background: "#f00" }));
		expect(result.conflicts).toEqual([{ kind: "field", key: "background" }]);
	});

	it("keeps a document field removed on one side removed", () => {
		const base = doc([rect("a")], { background: "#fff" });
		const result = merge(
			base,
			doc([rect("a")]),
			doc([rect("a", 70)], { background: "#fff" }),
		);
		expect(result.doc).toEqual(doc([rect("a", 70)]));
		expect("background" in result.doc).toBe(false);
	});

	it("preserves fields it does not know, on objects and on the document", () => {
		const base = doc(
			[rect("a", 0, { futureField: { deep: [1] } }), rect("b")],
			{ futureDocField: 1 },
		);
		const result = merge(
			base,
			doc([rect("a", 50, { futureField: { deep: [1] } }), rect("b")], {
				futureDocField: 1,
			}),
			doc(
				[
					rect("a", 0, { futureField: { deep: [1] } }),
					rect("b", 0, { other: true }),
				],
				{
					futureDocField: 1,
				},
			),
		);
		expect(objectOf(result.doc, "a")).toEqual(
			rect("a", 50, { futureField: { deep: [1] } }),
		);
		expect(objectOf(result.doc, "b")).toEqual(rect("b", 0, { other: true }));
		expect(result.doc).toMatchObject({ futureDocField: 1 });
	});

	it("does not count mine's key order as a change when theirs changed the object", () => {
		const base = doc([rect("a"), rect("b")]);
		const result = merge(
			base,
			doc([
				{ id: "a", type: "rect", height: 10, width: 10, y: 0, x: 0 },
				rect("b", 5),
			]),
			doc([rect("a", 70), rect("b")]),
		);
		expect(result.doc.root).toEqual([rect("a", 70), rect("b", 5)]);
		expect(result.conflicts).toEqual([]);
	});

	describe("inside a canvas object", () => {
		it("keeps an edit from each side to different objects of it", () => {
			const base = doc([canvasObject("c", [rect("a"), rect("b")])]);
			const result = merge(
				base,
				doc([canvasObject("c", [rect("a", 50), rect("b"), rect("m")])]),
				doc([canvasObject("c", [rect("a"), rect("b", 70), rect("t")])]),
			);
			expect(result.doc.root).toEqual([
				canvasObject("c", [rect("a", 50), rect("b", 70), rect("t"), rect("m")]),
			]);
			expect(result.conflicts).toEqual([]);
		});

		it("keeps an edit in it and a move of its frame, whichever side made which", () => {
			const base = doc([canvasObject("c", [rect("a")])]);
			const editedInside = doc([canvasObject("c", [rect("a", 50)])]);
			const movedFrame = doc([canvasObject("c", [rect("a")], { x: 300 })]);
			const both = [canvasObject("c", [rect("a", 50)], { x: 300 })];
			for (const [mine, theirs] of [
				[editedInside, movedFrame],
				[movedFrame, editedInside],
			]) {
				const result = merge(base, mine!, theirs!);
				expect(result.doc.root).toEqual(both);
				expect(result.conflicts).toEqual([]);
			}
		});

		it("lets the file win over the same object in it, keeping the person's others", () => {
			const base = doc([
				canvasObject("c", [rect("a"), rect("b"), rect("d"), rect("e")]),
			]);
			const result = merge(
				base,
				doc([canvasObject("c", [rect("a", 1), rect("b", 1), rect("d", 1)])]),
				doc([canvasObject("c", [rect("a", 2), rect("b"), rect("e", 2)])]),
			);
			expect(result.doc.root).toEqual([
				canvasObject("c", [rect("a", 2), rect("b", 1), rect("e", 2)]),
			]);
			expect(result.conflicts).toEqual([
				{ kind: "object", id: "a", reason: "changed-on-both" },
				{ kind: "object", id: "e", reason: "deleted-here" },
				{ kind: "object", id: "d", reason: "deleted-there" },
			]);
		});

		it("names the canvas object for the order and the fields of its document", () => {
			const base = doc([
				canvasObject("c", [rect("a"), rect("b"), rect("d")], {
					fields: { background: "white" },
				}),
			]);
			const result = merge(
				base,
				doc([
					canvasObject("c", [rect("b"), rect("a"), rect("d")], {
						fields: { background: "red" },
					}),
				]),
				doc([
					canvasObject("c", [rect("a"), rect("d"), rect("b")], {
						fields: { background: "blue" },
					}),
				]),
			);
			expect(result.doc.root).toEqual([
				canvasObject("c", [rect("a"), rect("d"), rect("b")], {
					fields: { background: "blue" },
				}),
			]);
			expect(result.conflicts).toEqual([
				{ kind: "order", id: "c" },
				{ kind: "field", key: "background", canvasId: "c" },
			]);
		});

		it("names a frame both sides changed and moved into different groups once", () => {
			const base = doc([
				canvasObject("c", [rect("a")]),
				group("g1", [rect("p")]),
				group("g2", [rect("q")]),
			]);
			const result = merge(
				base,
				doc([
					group("g1", [
						rect("p"),
						canvasObject("c", [rect("a", 50)], { x: 1 }),
					]),
					group("g2", [rect("q")]),
				]),
				doc([
					group("g1", [rect("p")]),
					group("g2", [rect("q"), canvasObject("c", [rect("a")], { x: 2 })]),
				]),
			);
			expect(shapeOf(result.doc)).toEqual([
				["g1", ["p"]],
				["g2", ["q", "c"]],
			]);
			expect(objectOf(result.doc, "c")).toEqual(
				canvasObject("c", [rect("a", 50)], { x: 2 }),
			);
			expect(result.conflicts).toEqual([
				{ kind: "object", id: "c", reason: "changed-on-both" },
			]);
		});

		it("takes the file's as a whole where the other side is no canvas object", () => {
			const base = doc([canvasObject("c", [rect("a")])]);
			const theirs = doc([rect("c", 9)]);
			const result = merge(
				base,
				doc([canvasObject("c", [rect("a", 50)])]),
				theirs,
			);
			expect(result.doc.root).toEqual(theirs.root);
			expect(result.conflicts).toEqual([
				{ kind: "object", id: "c", reason: "changed-on-both" },
			]);
		});

		it("takes an unknown type's `doc` as part of the one value it is", () => {
			const opaque = (x: number): Json => ({
				...canvasObject("c", [rect("a", x)]),
				type: "somebodyElses",
			});
			const result = merge(
				doc([opaque(0)]),
				doc([opaque(1)]),
				doc([opaque(2)]),
			);
			expect(result.doc.root).toEqual([opaque(2)]);
			expect(result.conflicts).toEqual([
				{ kind: "object", id: "c", reason: "changed-on-both" },
			]);
		});
	});

	describe("in a page document", () => {
		const changedOnBoth = (id: string): CanvasMergeConflict => ({
			kind: "object",
			id,
			reason: "changed-on-both",
		});
		const deletedHere = (id: string): CanvasMergeConflict => ({
			kind: "object",
			id,
			reason: "deleted-here",
		});
		const deletedThere = (id: string): CanvasMergeConflict => ({
			kind: "object",
			id,
			reason: "deleted-there",
		});
		const [p1, p2, p3, p4] = ["p1", "p2", "p3", "p4"].map((id) =>
			paragraph(id),
		) as [Json, Json, Json, Json];
		const joined = paragraph("p1", "p1p2");
		const rewritten = paragraph("p1", "rewritten in the file");

		it("merges paragraph by paragraph, the page's own fields apart from them", () => {
			const result = merge(
				pageDoc([p1, p2, p3]),
				pageDoc([paragraph("p1", "mine"), paragraph("new"), p2, p3]),
				pageDoc([p1, paragraph("p2", "theirs"), p3], { headingNumbers: true }),
			);
			expect(result.doc).toEqual(
				pageDoc(
					[
						paragraph("p1", "mine"),
						paragraph("new"),
						paragraph("p2", "theirs"),
						p3,
					],
					{ headingNumbers: true },
				),
			);
			expect(result.conflicts).toEqual([]);
		});

		it("keeps a page left without paragraphs, where a group would go", () => {
			const result = merge(pageDoc([p1, p2]), pageDoc([p2]), pageDoc([p1]));
			expect(result.doc).toEqual(pageDoc([]));
			expect(result.conflicts).toEqual([]);
		});

		it("names the page for an order of paragraphs both sides changed differently", () => {
			const result = merge(
				pageDoc([p1, p2, p3]),
				pageDoc([p3, p1, p2]),
				pageDoc([p2, p1, p3]),
			);
			expect(blocksOf(result.doc)).toEqual([p2, p1, p3]);
			expect(result.conflicts).toEqual([{ kind: "order", id: "body" }]);
		});

		it("keeps a paragraph the person joined onto one the file rewrote", () => {
			const result = merge(
				pageDoc([p1, p2, p3]),
				pageDoc([joined, p3]),
				pageDoc([rewritten, p2, p3]),
			);
			expect(blocksOf(result.doc)).toEqual([rewritten, p2, p3]);
			expect(result.conflicts).toEqual([
				changedOnBoth("p1"),
				deletedHere("p2"),
			]);
		});

		it("keeps a paragraph the person joined onto one the file deleted", () => {
			const result = merge(
				pageDoc([p1, p2, p3]),
				pageDoc([joined, p3]),
				pageDoc([p2, p3]),
			);
			expect(blocksOf(result.doc)).toEqual([p2, p3]);
			expect(result.conflicts).toEqual([deletedHere("p2"), deletedThere("p1")]);
		});

		it.each([
			["rewrote", [rewritten, p2, p3, p4]],
			["deleted", [p2, p3, p4]],
		])(
			"keeps every paragraph of a selection typed over whose first one the file %s",
			(_, theirBlocks) => {
				const result = merge(
					pageDoc([p1, p2, p3, p4]),
					pageDoc([paragraph("p1", "typed"), p4]),
					pageDoc(theirBlocks),
				);
				expect(blocksOf(result.doc)).toEqual(theirBlocks);
			},
		);

		it("puts the kept paragraph where the file has it, the person's order of the rest held", () => {
			const result = merge(
				pageDoc([p1, p2, p3, p4]),
				pageDoc([p4, joined, p3]),
				pageDoc([rewritten, p2, p3, p4]),
			);
			expect(blocksOf(result.doc)).toEqual([p4, rewritten, p2, p3]);
		});

		it("goes on past a paragraph the file removed too, which stays removed", () => {
			const result = merge(
				pageDoc([p1, p2, p3, p4]),
				pageDoc([paragraph("p1", "p1p2p3"), p4]),
				pageDoc([rewritten, p3, p4]),
			);
			expect(blocksOf(result.doc)).toEqual([rewritten, p3, p4]);
		});

		it("goes on past a block of an unknown type, kept or removed by the person", () => {
			const block = unknownBlock("u");
			const base = pageDoc([p1, block, p2, p3]);
			const theirs = pageDoc([rewritten, block, p2, p3]);
			for (const personsBlocks of [
				[joined, block, p3],
				[joined, p3],
			]) {
				expect(
					blocksOf(merge(base, pageDoc(personsBlocks), theirs).doc),
				).toEqual([rewritten, block, p2, p3]);
			}
		});

		it("leaves a block of an unknown type removed when no paragraph after it went too", () => {
			const block = unknownBlock("u");
			const result = merge(
				pageDoc([p1, p2, block, p3]),
				pageDoc([joined, p3]),
				pageDoc([rewritten, p2, block, p3]),
			);
			expect(blocksOf(result.doc)).toEqual([rewritten, p2, p3]);
			expect(result.conflicts).toEqual([
				changedOnBoth("p1"),
				deletedHere("p2"),
			]);
		});

		it("leaves what follows a block of an unknown type that lost removed, no text having gone there", () => {
			const block = unknownBlock("u");
			const theirsBlock = { ...block, text: "theirs" };
			const result = merge(
				pageDoc([block, p1, p2]),
				pageDoc([{ ...block, text: "mine" }, p2]),
				pageDoc([theirsBlock, p1, p2]),
			);
			expect(blocksOf(result.doc)).toEqual([theirsBlock, p2]);
			expect(result.conflicts).toEqual([changedOnBoth("u")]);
		});

		it("leaves what the person removed past a paragraph they kept removed", () => {
			const result = merge(
				pageDoc([p1, p2, p3, p4]),
				pageDoc([paragraph("p1", "mine"), p2, p4]),
				pageDoc([rewritten, p2, p3, p4]),
			);
			expect(blocksOf(result.doc)).toEqual([rewritten, p2, p4]);
			expect(result.conflicts).toEqual([changedOnBoth("p1")]);
		});

		it("leaves what follows a paragraph the person removed whole removed, no text having gone there", () => {
			const result = merge(
				pageDoc([p1, p2, p3]),
				pageDoc([p3]),
				pageDoc([rewritten, p2, p3]),
			);
			expect(blocksOf(result.doc)).toEqual([rewritten, p3]);
			expect(result.conflicts).toEqual([deletedHere("p1")]);
		});

		it("leaves the joined paragraph removed where the person's join won", () => {
			const result = merge(
				pageDoc([p1, p2, p3]),
				pageDoc([joined, p3]),
				pageDoc([p1, p2, paragraph("p3", "theirs")]),
			);
			expect(blocksOf(result.doc)).toEqual([joined, paragraph("p3", "theirs")]);
			expect(result.conflicts).toEqual([]);
		});

		it("leaves it removed where both sides joined it the same way", () => {
			const result = merge(
				pageDoc([p1, p2, p3]),
				pageDoc([joined, p3]),
				pageDoc([joined, p2, paragraph("p3", "theirs")]),
			);
			expect(blocksOf(result.doc)).toEqual([joined, paragraph("p3", "theirs")]);
			expect(result.conflicts).toEqual([]);
		});

		it("keeps no shape that way: one removed after a shape that lost stays removed", () => {
			const base = doc([group("g", [rect("a"), rect("b"), rect("d")])]);
			const result = merge(
				base,
				doc([group("g", [rect("a", 1), rect("d")])]),
				doc([group("g", [rect("a", 2), rect("b"), rect("d")])]),
			);
			expect(shapeOf(result.doc)).toEqual([["g", ["a", "d"]]]);
		});
	});
});
