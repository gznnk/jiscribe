import type { CanvasDoc } from "@jiscribe/canvas";
import { describe, expect, it } from "vitest";

import { canvasParser } from "../canvasDefinitions";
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

const doc = (root: Json[], fields: Json = {}): CanvasDoc =>
	({ version: 1, ...fields, root }) as unknown as CanvasDoc;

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
});

/** A canvas object holding a document of its own */
const canvas = (id: string, root: Json[], extra: Json = {}): Json => ({
	type: "canvas",
	id,
	x: 0,
	y: 0,
	width: 320,
	height: 200,
	doc: { version: 1, root },
	...extra,
});

/**
 * Every id of a file, those inside canvas objects included, sorted; repeats kept.
 * As the parser reads one: an object of an unknown type is not looked into
 */
const allIdsOf = (merged: CanvasDoc): string[] => {
	const listIds = (members: Json[]): string[] =>
		members.flatMap(({ type, id, children, doc: nestedDoc }) => [
			id as string,
			...(type === "group" ? listIds(children as Json[]) : []),
			...(type === "canvas"
				? listIds((nestedDoc as { root: Json[] }).root)
				: []),
		]);
	return listIds(merged.root as unknown as Json[]).sort();
};

const objectConflict = (
	id: string,
	reason: "changed-on-both" | "deleted-here" | "deleted-there",
): CanvasMergeConflict => ({ kind: "object", id, reason });

/**
 * Merges and checks what holds of every merge below: no id twice, and a file the
 * parser takes, without which the viewer drops every unsaved edit
 */
const mergeWhole = (base: CanvasDoc, mine: CanvasDoc, theirs: CanvasDoc) => {
	const result = merge(base, mine, theirs);
	const ids = allIdsOf(result.doc);
	expect(ids).toEqual([...new Set(ids)]);
	expect(canvasParser.parse(JSON.stringify(result.doc)).kind).toBe("ok");
	return result;
};

describe("mergeCanvasDocs, shapes moved between canvas objects", () => {
	// The person moved "moved" out of A into B; "o" is outside both
	const srcCanvas = canvas("A", [rect("moved"), rect("a")]);
	const destCanvas = canvas("B", [rect("b")]);
	const srcCanvasAfter = canvas("A", [rect("a")]);
	const destCanvasAfter = canvas("B", [rect("b"), rect("moved", 30)]);
	const base = doc([srcCanvas, destCanvas, rect("o")]);
	const mine = doc([srcCanvasAfter, destCanvasAfter, rect("o")]);
	const srcCanvasOfFile = canvas("A", [rect("moved"), rect("a", 70)]);
	const destCanvasOfFile = canvas("B", [rect("b", 70)]);

	it("keeps the move when the file changed neither canvas object", () => {
		const result = mergeWhole(
			base,
			mine,
			doc([srcCanvas, destCanvas, rect("o", 70)]),
		);
		expect(result.doc.root).toEqual([
			srcCanvasAfter,
			destCanvasAfter,
			rect("o", 70),
		]);
		expect(result.conflicts).toEqual([]);
	});

	it("takes both from the file when it changed the one the shape left", () => {
		const theirs = doc([srcCanvasOfFile, destCanvas, rect("o")]);
		const result = mergeWhole(base, mine, theirs);
		expect(result.doc).toEqual(theirs);
		expect(result.conflicts).toEqual([
			objectConflict("A", "changed-on-both"),
			objectConflict("B", "changed-on-both"),
		]);
	});

	it("takes both from the file when it changed the one the shape went into", () => {
		const theirs = doc([srcCanvas, destCanvasOfFile, rect("o")]);
		const result = mergeWhole(base, mine, theirs);
		expect(result.doc).toEqual(theirs);
		expect(result.conflicts).toEqual([
			objectConflict("A", "changed-on-both"),
			objectConflict("B", "changed-on-both"),
		]);
	});

	it("keeps the shape where it went when the file deleted the one it left", () => {
		const result = mergeWhole(base, mine, doc([destCanvas, rect("o")]));
		expect(result.doc.root).toEqual([destCanvasAfter, rect("o")]);
		expect(result.conflicts).toEqual([objectConflict("A", "deleted-there")]);
	});

	it("puts the shape back when the file deleted the one it went into", () => {
		const theirs = doc([srcCanvas, rect("o")]);
		const result = mergeWhole(base, mine, theirs);
		expect(result.doc).toEqual(theirs);
		expect(result.conflicts).toEqual([
			objectConflict("A", "changed-on-both"),
			objectConflict("B", "deleted-there"),
		]);
	});

	it.each([
		{
			grouped: "the one the shape left",
			theirsRoot: [group("g", [srcCanvas, rect("o")]), destCanvas],
			mergedRoot: [group("g", [srcCanvasAfter, rect("o")]), destCanvasAfter],
		},
		{
			grouped: "the one the shape went into",
			theirsRoot: [srcCanvas, group("g", [destCanvas, rect("o")])],
			mergedRoot: [srcCanvasAfter, group("g", [destCanvasAfter, rect("o")])],
		},
	])(
		"keeps the move when the file only grouped $grouped",
		({ theirsRoot, mergedRoot }) => {
			const result = mergeWhole(base, mine, doc(theirsRoot));
			expect(result.doc.root).toEqual(mergedRoot);
			expect(result.conflicts).toEqual([]);
		},
	);

	it("leaves the shape in the third canvas object the file moved it to", () => {
		const thirdCanvas = canvas("C", [rect("c")]);
		const theirs = doc([
			srcCanvasAfter,
			destCanvas,
			canvas("C", [rect("c"), rect("moved", 90)]),
		]);
		const result = mergeWhole(
			doc([srcCanvas, destCanvas, thirdCanvas]),
			doc([srcCanvasAfter, destCanvasAfter, thirdCanvas]),
			theirs,
		);
		expect(result.doc).toEqual(theirs);
		expect(result.conflicts).toEqual([objectConflict("B", "changed-on-both")]);
	});

	it.each([
		{ place: "at the top level", outerObjects: [rect("moved", 90), rect("o")] },
		{
			place: "in a group",
			outerObjects: [group("g", [rect("moved", 90), rect("o")])],
		},
	])(
		"leaves the shape outside where the file moved it, $place",
		({ outerObjects }) => {
			const theirs = doc([srcCanvasAfter, destCanvas, ...outerObjects]);
			const result = mergeWhole(base, mine, theirs);
			expect(result.doc).toEqual(theirs);
			expect(result.conflicts).toEqual([
				objectConflict("B", "changed-on-both"),
			]);
		},
	);

	it("keeps the shape where it went when the file deleted the shape itself", () => {
		const srcCanvasWithoutMoved = canvas("A", [rect("a", 70)]);
		const result = mergeWhole(
			base,
			mine,
			doc([srcCanvasWithoutMoved, destCanvas, rect("o")]),
		);
		expect(result.doc.root).toEqual([
			srcCanvasWithoutMoved,
			destCanvasAfter,
			rect("o"),
		]);
		expect(result.conflicts).toEqual([objectConflict("A", "changed-on-both")]);
	});

	it("ties no canvas objects when the person only edited inside them", () => {
		const srcCanvasEdited = canvas("A", [rect("moved", 5), rect("a")]);
		const result = mergeWhole(
			base,
			doc([
				srcCanvasEdited,
				canvas("B", [rect("b"), rect("added")]),
				rect("o"),
			]),
			doc([srcCanvas, destCanvasOfFile, rect("o")]),
		);
		expect(result.doc.root).toEqual([
			srcCanvasEdited,
			destCanvasOfFile,
			rect("o"),
		]);
		expect(result.conflicts).toEqual([objectConflict("B", "changed-on-both")]);
	});

	it("names the canvas objects among the other conflicts in document order", () => {
		const theirs = doc([srcCanvasOfFile, rect("o", 70), destCanvas]);
		const result = mergeWhole(
			doc([srcCanvas, rect("o"), destCanvas]),
			doc([srcCanvasAfter, rect("o", 50), destCanvasAfter]),
			theirs,
		);
		expect(result.doc).toEqual(theirs);
		expect(result.conflicts).toEqual([
			objectConflict("A", "changed-on-both"),
			objectConflict("o", "changed-on-both"),
			objectConflict("B", "changed-on-both"),
		]);
	});

	describe("the person deleted the one the shape left", () => {
		const mineWithoutSrc = doc([destCanvasAfter, rect("o")]);

		it("keeps the move when the file changed neither", () => {
			const result = mergeWhole(
				base,
				mineWithoutSrc,
				doc([srcCanvas, destCanvas, rect("o", 70)]),
			);
			expect(result.doc.root).toEqual([destCanvasAfter, rect("o", 70)]);
			expect(result.conflicts).toEqual([]);
		});

		it.each([
			{
				change: "changed it",
				theirsRoot: [srcCanvasOfFile, destCanvas, rect("o")],
			},
			{
				change: "only grouped it",
				theirsRoot: [group("g", [srcCanvas, rect("o")]), destCanvas],
			},
			{
				change: "changed the one the shape went into",
				theirsRoot: [srcCanvas, destCanvasOfFile, rect("o")],
			},
		])("takes both from the file when the file $change", ({ theirsRoot }) => {
			const result = mergeWhole(base, mineWithoutSrc, doc(theirsRoot));
			expect(result.doc.root).toEqual(theirsRoot);
			expect(result.conflicts).toEqual([
				objectConflict("A", "deleted-here"),
				objectConflict("B", "changed-on-both"),
			]);
		});

		it("puts the shape back when the file deleted the one it went into", () => {
			const theirs = doc([srcCanvas, rect("o")]);
			const result = mergeWhole(base, mineWithoutSrc, theirs);
			expect(result.doc).toEqual(theirs);
			expect(result.conflicts).toEqual([
				objectConflict("A", "deleted-here"),
				objectConflict("B", "deleted-there"),
			]);
		});

		it("names only the other when the file deleted it too", () => {
			const theirs = doc([destCanvasOfFile, rect("o")]);
			const result = mergeWhole(base, mineWithoutSrc, theirs);
			expect(result.doc).toEqual(theirs);
			expect(result.conflicts).toEqual([
				objectConflict("B", "changed-on-both"),
			]);
		});
	});

	describe("the one the shape went into is only the person's", () => {
		const baseWithoutDest = doc([srcCanvas, rect("o")]);

		it("keeps the move when the file left the other alone", () => {
			const result = mergeWhole(
				baseWithoutDest,
				mine,
				doc([srcCanvas, rect("o", 70)]),
			);
			expect(result.doc.root).toEqual([
				srcCanvasAfter,
				destCanvasAfter,
				rect("o", 70),
			]);
			expect(result.conflicts).toEqual([]);
		});

		it("drops it when the file changed the other", () => {
			const theirs = doc([srcCanvasOfFile, rect("o")]);
			const result = mergeWhole(baseWithoutDest, mine, theirs);
			expect(result.doc).toEqual(theirs);
			expect(result.conflicts).toEqual([
				objectConflict("A", "changed-on-both"),
				objectConflict("B", "changed-on-both"),
			]);
		});

		it("keeps it when the file deleted the other", () => {
			const result = mergeWhole(baseWithoutDest, mine, doc([rect("o")]));
			expect(result.doc.root).toEqual([destCanvasAfter, rect("o")]);
			expect(result.conflicts).toEqual([objectConflict("A", "deleted-there")]);
		});
	});

	describe("moves from A into B and from B into C", () => {
		const thirdCanvas = canvas("C", [rect("c")]);
		const chainBase = doc([
			srcCanvas,
			canvas("B", [rect("b"), rect("onward")]),
			thirdCanvas,
		]);
		const chainMine = doc([
			srcCanvasAfter,
			destCanvasAfter,
			canvas("C", [rect("c"), rect("onward", 30)]),
		]);

		it("keeps both moves when the file changed none of the three", () => {
			const result = mergeWhole(
				chainBase,
				chainMine,
				doc([...chainBase.root, rect("added")] as unknown as Json[]),
			);
			expect(result.doc.root).toEqual([...chainMine.root, rect("added")]);
			expect(result.conflicts).toEqual([]);
		});

		it.each([
			{ changed: "A", index: 0, changedCanvas: srcCanvasOfFile },
			{
				changed: "B",
				index: 1,
				changedCanvas: canvas("B", [rect("b", 70), rect("onward")]),
			},
			{ changed: "C", index: 2, changedCanvas: canvas("C", [rect("c", 70)]) },
		])(
			"takes all three from the file when it changed $changed",
			({ index, changedCanvas }) => {
				const theirs = doc(
					chainBase.root.map((object, position) =>
						position === index ? changedCanvas : object,
					) as Json[],
				);
				const result = mergeWhole(chainBase, chainMine, theirs);
				expect(result.doc).toEqual(theirs);
				expect(result.conflicts).toEqual([
					objectConflict("A", "changed-on-both"),
					objectConflict("B", "changed-on-both"),
					objectConflict("C", "changed-on-both"),
				]);
			},
		);
	});

	it("leaves a move between two other canvas objects alone", () => {
		const otherSrcAfter = canvas("D", [rect("d")]);
		const otherDestAfter = canvas("E", [rect("e"), rect("other", 30)]);
		const otherBase = [
			canvas("D", [rect("d"), rect("other")]),
			canvas("E", [rect("e")]),
		];
		const result = mergeWhole(
			doc([srcCanvas, destCanvas, ...otherBase]),
			doc([srcCanvasAfter, destCanvasAfter, otherSrcAfter, otherDestAfter]),
			doc([srcCanvasOfFile, destCanvas, ...otherBase]),
		);
		expect(result.doc.root).toEqual([
			srcCanvasOfFile,
			destCanvas,
			otherSrcAfter,
			otherDestAfter,
		]);
		expect(result.conflicts).toEqual([
			objectConflict("A", "changed-on-both"),
			objectConflict("B", "changed-on-both"),
		]);
	});

	it.each([
		{
			move: "out of its group",
			srcRoot: [group("ga", [rect("moved"), rect("a1"), rect("a2")])],
			srcRootAfter: [group("ga", [rect("a1"), rect("a2")])],
			destRootAfter: [rect("b"), rect("moved", 30)],
		},
		{
			move: "with its whole group",
			srcRoot: [group("ga", [rect("moved"), rect("a1")]), rect("a2")],
			srcRootAfter: [rect("a2")],
			destRootAfter: [rect("b"), group("ga", [rect("moved", 30), rect("a1")])],
		},
		{
			move: "and into a group there",
			srcRoot: [rect("moved"), rect("a1"), rect("a2")],
			srcRootAfter: [rect("a1"), rect("a2")],
			destRootAfter: [group("gb", [rect("b"), rect("moved", 30)])],
		},
	])(
		"takes both from the file when it changed either, a shape moved $move",
		({ srcRoot, srcRootAfter, destRootAfter }) => {
			const groupedBase = doc([canvas("A", srcRoot), destCanvas]);
			const groupedMine = doc([
				canvas("A", srcRootAfter),
				canvas("B", destRootAfter),
			]);
			for (const theirs of [
				doc([canvas("A", [...srcRoot, rect("added")]), destCanvas]),
				doc([canvas("A", srcRoot), destCanvasOfFile]),
			]) {
				const result = mergeWhole(groupedBase, groupedMine, theirs);
				expect(result.doc).toEqual(theirs);
				expect(result.conflicts).toEqual([
					objectConflict("A", "changed-on-both"),
					objectConflict("B", "changed-on-both"),
				]);
			}
		},
	);
});

describe("mergeCanvasDocs, shapes moved between the outer document and a canvas object", () => {
	const canvasOfFile = canvas("A", [rect("a", 70)]);

	it("keeps a shape put into a canvas object the file left alone", () => {
		const canvasAfter = canvas("A", [rect("a"), rect("s", 30)]);
		const result = mergeWhole(
			doc([canvas("A", [rect("a")]), rect("s"), rect("o")]),
			doc([canvasAfter, rect("o")]),
			doc([canvas("A", [rect("a")]), rect("s"), rect("o", 70)]),
		);
		expect(result.doc.root).toEqual([canvasAfter, rect("o", 70)]);
		expect(result.conflicts).toEqual([]);
	});

	it("keeps a shape taken out of a canvas object the file left alone", () => {
		const result = mergeWhole(
			doc([canvas("A", [rect("a"), rect("s")]), rect("o")]),
			doc([canvas("A", [rect("a")]), rect("o"), rect("s", 30)]),
			doc([canvas("A", [rect("a"), rect("s")]), rect("o", 70)]),
		);
		expect(result.doc.root).toEqual([
			canvas("A", [rect("a")]),
			rect("o", 70),
			rect("s", 30),
		]);
		expect(result.conflicts).toEqual([]);
	});

	it("keeps a shape taken out of a canvas object the file deleted", () => {
		const result = mergeWhole(
			doc([canvas("A", [rect("a"), rect("s")]), rect("o")]),
			doc([canvas("A", [rect("a")]), rect("o"), rect("s", 30)]),
			doc([rect("o")]),
		);
		expect(result.doc.root).toEqual([rect("o"), rect("s", 30)]);
		expect(result.conflicts).toEqual([objectConflict("A", "deleted-there")]);
	});

	it("puts a shape back outside when the file changed the canvas object it went into", () => {
		const theirs = doc([canvasOfFile, rect("s"), rect("o")]);
		const result = mergeWhole(
			doc([canvas("A", [rect("a")]), rect("s"), rect("o")]),
			doc([canvas("A", [rect("a"), rect("s", 30)]), rect("o")]),
			theirs,
		);
		expect(result.doc).toEqual(theirs);
		expect(result.conflicts).toEqual([
			objectConflict("A", "changed-on-both"),
			objectConflict("s", "deleted-here"),
		]);
	});

	it("leaves a shape outside when the file changed the shape", () => {
		const theirs = doc([canvas("A", [rect("a")]), rect("s", 90), rect("o")]);
		const result = mergeWhole(
			doc([canvas("A", [rect("a")]), rect("s"), rect("o")]),
			doc([canvas("A", [rect("a"), rect("s", 30)]), rect("o")]),
			theirs,
		);
		expect(result.doc).toEqual(theirs);
		expect(result.conflicts).toEqual([
			objectConflict("A", "changed-on-both"),
			objectConflict("s", "deleted-here"),
		]);
	});

	it("puts a shape back inside when the file changed the canvas object it left", () => {
		const theirs = doc([canvas("A", [rect("a", 70), rect("s")]), rect("o")]);
		const result = mergeWhole(
			doc([canvas("A", [rect("a"), rect("s")]), rect("o")]),
			doc([canvas("A", [rect("a")]), rect("s", 30), rect("o")]),
			theirs,
		);
		expect(result.doc).toEqual(theirs);
		expect(result.conflicts).toEqual([
			objectConflict("A", "changed-on-both"),
			objectConflict("s", "changed-on-both"),
		]);
	});

	it("puts a shape back outside when another move takes the canvas object it went into to the file", () => {
		const theirs = doc([
			canvas("A", [rect("moved"), rect("a", 70)]),
			canvas("B", [rect("b")]),
			rect("s"),
		]);
		const result = mergeWhole(
			doc([
				canvas("A", [rect("moved"), rect("a")]),
				canvas("B", [rect("b")]),
				rect("s"),
			]),
			doc([
				canvas("A", [rect("a")]),
				canvas("B", [rect("b"), rect("moved", 30), rect("s", 60)]),
			]),
			theirs,
		);
		expect(result.doc).toEqual(theirs);
		expect(result.conflicts).toEqual([
			objectConflict("A", "changed-on-both"),
			objectConflict("B", "changed-on-both"),
			objectConflict("s", "deleted-here"),
		]);
	});

	it("puts a whole group back outside, its members in it", () => {
		const theirs = doc([
			canvasOfFile,
			group("g", [rect("x"), rect("y")]),
			rect("o"),
		]);
		const result = mergeWhole(
			doc([
				canvas("A", [rect("a")]),
				group("g", [rect("x"), rect("y")]),
				rect("o"),
			]),
			doc([
				canvas("A", [rect("a"), group("g", [rect("x", 30), rect("y")])]),
				rect("o"),
			]),
			theirs,
		);
		expect(result.doc).toEqual(theirs);
		expect(result.conflicts).toEqual([
			objectConflict("A", "changed-on-both"),
			objectConflict("g", "deleted-here"),
			objectConflict("x", "deleted-here"),
			objectConflict("y", "deleted-here"),
		]);
	});

	it("puts a whole group back inside, its members in it", () => {
		const srcGroup = group("g", [rect("x"), rect("y")]);
		const theirs = doc([canvas("A", [rect("a", 70), srcGroup]), rect("o")]);
		const result = mergeWhole(
			doc([canvas("A", [rect("a"), srcGroup]), rect("o")]),
			doc([
				canvas("A", [rect("a")]),
				rect("o"),
				group("g", [rect("x", 30), rect("y")]),
			]),
			theirs,
		);
		expect(result.doc).toEqual(theirs);
		expect(result.conflicts).toEqual([
			objectConflict("A", "changed-on-both"),
			objectConflict("g", "changed-on-both"),
			objectConflict("x", "changed-on-both"),
			objectConflict("y", "changed-on-both"),
		]);
	});

	it("puts a member back into the group it left, or where the group dissolved since was", () => {
		const baseWithGroup = (members: Json[]) =>
			doc([
				rect("o"),
				group("g", members),
				rect("p"),
				canvas("A", [rect("a")]),
			]);
		const canvasAfter = canvas("A", [rect("a"), rect("x", 30)]);
		const standingGroup = [rect("x"), rect("y"), rect("z")];
		expect(
			mergeWhole(
				baseWithGroup(standingGroup),
				doc([
					rect("o"),
					group("g", [rect("y"), rect("z")]),
					rect("p"),
					canvasAfter,
				]),
				doc([rect("o"), group("g", standingGroup), rect("p"), canvasOfFile]),
			).doc.root,
		).toEqual([rect("o"), group("g", standingGroup), rect("p"), canvasOfFile]);

		const dissolvedGroup = [rect("x"), rect("y")];
		expect(
			mergeWhole(
				baseWithGroup(dissolvedGroup),
				doc([rect("o"), rect("y"), rect("p"), canvasAfter]),
				doc([rect("o"), group("g", dissolvedGroup), rect("p"), canvasOfFile]),
			).doc.root,
		).toEqual([rect("o"), rect("x"), rect("y"), rect("p"), canvasOfFile]);
	});

	it("puts a shape back next to its neighbours in an order the person changed", () => {
		const result = mergeWhole(
			doc([canvas("A", [rect("a")]), rect("s"), rect("p"), rect("q")]),
			doc([rect("q"), canvas("A", [rect("a"), rect("s", 30)]), rect("p")]),
			doc([canvasOfFile, rect("s"), rect("p"), rect("q")]),
		);
		expect(shapeOf(result.doc)).toEqual(["q", "A", "s", "p"]);
	});
});

describe("mergeCanvasDocs, connectors around a move the file wins", () => {
	const withFreeEnd = (object: Json, side: "source" | "target"): Json => ({
		...object,
		[side]: { anchor: { kind: "free", point: { x: 5, y: 5 } } },
	});
	const canvasOfFile = canvas("A", [rect("a", 70)]);

	it.each([
		{ other: "a shape", otherObject: rect("p") },
		{ other: "a canvas object", otherObject: canvas("p", [rect("inner")]) },
	])(
		"brings back with a connector $other the person deleted from its other end",
		({ otherObject }) => {
			const outside = [rect("s"), otherObject, connector("c", "s", "p")];
			const theirs = doc([canvasOfFile, ...outside]);
			const result = mergeWhole(
				doc([canvas("A", [rect("a")]), ...outside]),
				doc([
					canvas("A", [
						rect("a"),
						rect("s", 30),
						withFreeEnd(connector("c", "s", "p"), "target"),
					]),
				]),
				theirs,
			);
			expect(result.doc).toEqual(theirs);
			expect(result.conflicts).toEqual([
				objectConflict("A", "changed-on-both"),
				objectConflict("s", "deleted-here"),
				objectConflict("p", "deleted-here"),
				objectConflict("c", "deleted-here"),
			]);
		},
	);

	it("keeps the person's edit of the object at its other end where that is still there", () => {
		const outside = [rect("s"), rect("p"), connector("c", "s", "p")];
		const result = mergeWhole(
			doc([canvas("A", [rect("a")]), ...outside]),
			doc([
				canvas("A", [
					rect("a"),
					rect("s", 30),
					withFreeEnd(connector("c", "s", "p"), "target"),
				]),
				rect("p", 50),
			]),
			doc([canvasOfFile, ...outside]),
		);
		expect(result.doc.root).toEqual([
			canvasOfFile,
			rect("s"),
			rect("p", 50),
			connector("c", "s", "p"),
		]);
	});

	it("leaves a connector on an object the file deleted alone where no move is broken", () => {
		const canvasAfter = canvas("A", [rect("a"), rect("s", 30)]);
		const connectorAdded = connector("c", "o", "p");
		const result = merge(
			doc([canvas("A", [rect("a")]), rect("s"), rect("o"), rect("p")]),
			doc([canvasAfter, rect("o"), rect("p"), connectorAdded]),
			doc([canvas("A", [rect("a")]), rect("s"), rect("o")]),
		);
		expect(result.doc.root).toEqual([canvasAfter, rect("o"), connectorAdded]);
		expect(result.conflicts).toEqual([]);
	});

	it("brings back the object at the other end alone where the person deleted its whole group", () => {
		const result = mergeWhole(
			doc([
				canvas("A", [rect("a")]),
				rect("s"),
				group("g", [rect("p"), rect("r")]),
				rect("o"),
				connector("c", "s", "p"),
			]),
			doc([
				canvas("A", [
					rect("a"),
					rect("s", 30),
					withFreeEnd(connector("c", "s", "p"), "target"),
				]),
				rect("o"),
			]),
			doc([
				canvasOfFile,
				rect("s"),
				group("g", [rect("p"), rect("r")]),
				rect("o"),
				connector("c", "s", "p"),
			]),
		);
		expect(result.doc.root).toEqual([
			canvasOfFile,
			rect("s"),
			rect("p"),
			rect("o"),
			connector("c", "s", "p"),
		]);
	});

	it("goes on from what it brings back to its own move and connectors", () => {
		// "c1" is on "p", which went into C along with "c2", whose other end "q" is
		// deleted. The file changed A alone
		const outside = [
			rect("s"),
			rect("p"),
			rect("q"),
			connector("c1", "s", "p"),
			connector("c2", "p", "q"),
		];
		const theirs = doc([canvasOfFile, canvas("C", [rect("c")]), ...outside]);
		const result = mergeWhole(
			doc([canvas("A", [rect("a")]), canvas("C", [rect("c")]), ...outside]),
			doc([
				canvas("A", [
					rect("a"),
					rect("s", 30),
					withFreeEnd(connector("c1", "s", "p"), "target"),
				]),
				canvas("C", [
					rect("c"),
					rect("p", 30),
					withFreeEnd(connector("c2", "p", "q"), "target"),
				]),
			]),
			theirs,
		);
		expect(result.doc).toEqual(theirs);
		expect(result.conflicts).toEqual([
			objectConflict("A", "changed-on-both"),
			objectConflict("C", "changed-on-both"),
			...["s", "p", "q", "c1", "c2"].map((id) =>
				objectConflict(id, "deleted-here"),
			),
		]);
	});

	it("takes the connectors the person put on a shape that goes, and no others", () => {
		const result = mergeWhole(
			doc([
				canvas("A", [rect("a"), rect("s")]),
				rect("o"),
				rect("p"),
				withFreeEnd(connector("attached", "s", "o"), "source"),
			]),
			doc([
				canvas("A", [rect("a")]),
				rect("o"),
				rect("p"),
				connector("attached", "s", "o"),
				rect("s", 30),
				connector("added", "p", "s"),
				connector("elsewhere", "o", "p"),
			]),
			doc([
				canvas("A", [rect("a", 70), rect("s")]),
				rect("o"),
				rect("p"),
				withFreeEnd(connector("attached", "s", "o"), "source"),
			]),
		);
		expect(result.doc.root).toEqual([
			canvas("A", [rect("a", 70), rect("s")]),
			rect("o"),
			rect("p"),
			withFreeEnd(connector("attached", "s", "o"), "source"),
			connector("elsewhere", "o", "p"),
		]);
		expect(result.conflicts).toEqual(
			["A", "attached", "s", "added"].map((id) =>
				objectConflict(id, "changed-on-both"),
			),
		);
	});

	it("takes the connector the person put on a canvas object that goes, not one on a canvas object the file has", () => {
		const theirs = doc([
			canvas("A", [rect("moved"), rect("a", 70)]),
			rect("o"),
		]);
		const result = mergeWhole(
			doc([canvas("A", [rect("moved"), rect("a")]), rect("o")]),
			doc([
				canvas("A", [rect("a")]),
				rect("o"),
				canvas("B", [rect("moved", 30)]),
				connector("c", "o", "B"),
				connector("kept", "o", "A"),
			]),
			theirs,
		);
		expect(result.doc.root).toEqual([
			...theirs.root,
			connector("kept", "o", "A"),
		]);
		expect(result.conflicts).toEqual(
			["A", "B", "c"].map((id) => objectConflict(id, "changed-on-both")),
		);
	});
});

describe("mergeCanvasDocs, an object of an unknown type holding a canvas object", () => {
	// The parser keeps such an object as it is and never looks inside it
	const nestedDocs = [
		{ holding: "no root", nestedDoc: {} },
		{ holding: "a root of no objects", nestedDoc: { root: [null, {}] } },
		{
			holding: "a group of no objects",
			nestedDoc: { root: [{ type: "group", id: "g", children: [null] }] },
		},
	];
	const unknownObject = (nestedDoc: Json): Json => ({
		type: "futureContainer",
		id: "u",
		children: [{ type: "canvas", id: "k", doc: nestedDoc }],
	});
	const srcCanvas = canvas("A", [rect("moved"), rect("a")]);
	const srcCanvasAfter = canvas("A", [rect("a")]);
	const destCanvas = canvas("B", [rect("b")]);
	const destCanvasAfter = canvas("B", [rect("b"), rect("moved", 30)]);

	it.each(nestedDocs)(
		"keeps a move beside one on both sides, its document holding $holding",
		({ nestedDoc }) => {
			const unknown = unknownObject(nestedDoc);
			const result = mergeWhole(
				doc([srcCanvas, destCanvas, unknown, rect("o")]),
				doc([srcCanvasAfter, destCanvasAfter, unknown, rect("o")]),
				doc([srcCanvas, destCanvas, unknown, rect("o", 70)]),
			);
			expect(result.doc.root).toEqual([
				srcCanvasAfter,
				destCanvasAfter,
				unknown,
				rect("o", 70),
			]);
			expect(result.conflicts).toEqual([]);
		},
	);

	it.each(nestedDocs)(
		"keeps the deletion of one only base has, its document holding $holding",
		({ nestedDoc }) => {
			const unknown = unknownObject(nestedDoc);
			const result = mergeWhole(
				doc([unknown, rect("o")]),
				doc([rect("o")]),
				doc([unknown, rect("o", 70)]),
			);
			expect(result.doc.root).toEqual([rect("o", 70)]);
			expect(result.conflicts).toEqual([]);
		},
	);
});
