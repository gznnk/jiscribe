import type { CanvasDoc } from "@jiscribe/canvas";
import { settleFlows } from "@jiscribe/doc";
import {
	createEstimateTextMeasurement,
	offerTextMeasurement,
	roundDocCoordinate,
} from "@jiscribe/doc/unstable";
import { standardObjectDocDefinitions } from "@jiscribe/standard-shapes/doc";
import { beforeAll, describe, expect, it } from "vitest";

import {
	isSameJsonValue,
	mergeCanvasDocs,
	type CanvasMergeConflict,
} from "../viewer/mergeCanvasDocs";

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
	mergeCanvasDocs({ base, mine, theirs }, standardObjectDocDefinitions);

describe("isSameJsonValue", () => {
	it("ignores the order of object keys", () => {
		expect(
			isSameJsonValue({ a: 1, b: { c: 2, d: 3 } }, { b: { d: 3, c: 2 }, a: 1 }),
		).toBe(true);
	});

	it("keeps the order of array items", () => {
		expect(isSameJsonValue([1, 2], [2, 1])).toBe(false);
	});

	it("counts a key holding undefined as absent", () => {
		expect(isSameJsonValue({ a: 1, b: undefined }, { a: 1 })).toBe(true);
	});

	it("tells an empty array from an empty object and from null", () => {
		expect(isSameJsonValue([], {})).toBe(false);
		expect(isSameJsonValue(null, {})).toBe(false);
	});
});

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

describe("mergeCanvasDocs on a flow", () => {
	// A flow lays its texts out at its inner width, which measures them
	beforeAll(() => {
		offerTextMeasurement(createEstimateTextMeasurement());
	});

	const paragraph = (id: string, text: string): Json => ({
		type: "text",
		id,
		x: 0,
		y: 0,
		text,
	});

	const flow = (children: Json[]): Json => ({
		type: "flow",
		id: "spec",
		x: 80,
		y: 80,
		width: 400,
		children,
	});

	/** A document holding `root`, settled as a host reading it from a file would */
	const settledDoc = (root: Json[]): CanvasDoc => {
		const settled = doc(structuredClone(root));
		settleFlows(settled, standardObjectDocDefinitions);
		return settled;
	};

	/** The same document with `edit` applied, settled again as a canvas or the doc ops leave it */
	const editedDoc = (
		source: CanvasDoc,
		edit: (root: Json[]) => void,
	): CanvasDoc => {
		const edited = structuredClone(source);
		edit(edited.root as unknown as Json[]);
		settleFlows(edited, standardObjectDocDefinitions);
		return edited;
	};

	const childrenOf = (root: Json[]): Json[] =>
		(root.find((object) => object.id === "spec") as { children: Json[] })
			.children;

	const LONG_TEXT = Array.from({ length: 40 }, () => "word").join(" ");

	it("keeps the file's edit to a paragraph above and the person's to one below, which the first one pushed down", () => {
		const base = settledDoc([
			flow([paragraph("top", "Intro"), paragraph("bottom", "Details")]),
		]);
		const theirs = editedDoc(base, (root) => {
			childrenOf(root)[0].text = LONG_TEXT;
		});
		const mine = editedDoc(base, (root) => {
			childrenOf(root)[1].text = "Details, revised";
		});
		// The precondition the merge has to see past: the file moved the bottom paragraph
		expect(objectOf(theirs, "bottom")?.y).not.toBe(objectOf(base, "bottom")?.y);

		const result = merge(base, mine, theirs);

		expect(result.conflicts).toEqual([]);
		expect(objectOf(result.doc, "top")?.text).toBe(LONG_TEXT);
		expect(objectOf(result.doc, "bottom")?.text).toBe("Details, revised");
		expect(objectOf(result.doc, "bottom")?.y).toBe(
			objectOf(theirs, "bottom")?.y,
		);
	});

	it("keeps the person's move of a shape inside a group the flow stacks, while the file pushed the group down", () => {
		const base = settledDoc([
			flow([
				paragraph("top", "Intro"),
				group("figure", [rect("left", 0), rect("right", 200)]),
			]),
		]);
		const theirs = editedDoc(base, (root) => {
			childrenOf(root)[0].text = LONG_TEXT;
		});
		const mine = editedDoc(base, (root) => {
			const figure = childrenOf(root)[1] as { children: Json[] };
			figure.children[1].x = (figure.children[1].x as number) + 30;
		});

		const result = merge(base, mine, theirs);

		expect(result.conflicts).toEqual([]);
		const left = objectOf(result.doc, "left");
		const right = objectOf(result.doc, "right");
		expect((right?.x as number) - (left?.x as number)).toBe(230);
		expect(left?.y).toBe(objectOf(theirs, "left")?.y);
		expect(objectOf(result.doc, "top")?.text).toBe(LONG_TEXT);
	});

	it("keeps the person's wider flow and the file's rewritten paragraph, the text's width being the flow's to derive", () => {
		const base = settledDoc([flow([paragraph("only", "Draft")])]);
		const mine = editedDoc(base, (root) => {
			root[0].width = 600;
		});
		const theirs = editedDoc(base, (root) => {
			childrenOf(root)[0].text = "Final";
		});

		const result = merge(base, mine, theirs);

		expect(result.conflicts).toEqual([]);
		expect(objectOf(result.doc, "spec")?.width).toBe(600);
		expect(objectOf(result.doc, "only")).toMatchObject({
			text: "Final",
			width: 600 - 2 * 24,
		});
	});

	it("keeps the person's fill on a flow the file made taller, the height being the flow's to derive", () => {
		const base = settledDoc([flow([paragraph("only", "Draft")])]);
		const mine = editedDoc(base, (root) => {
			root[0].fill = "#ffffff";
		});
		const theirs = editedDoc(base, (root) => {
			childrenOf(root)[0].text = LONG_TEXT;
		});

		const result = merge(base, mine, theirs);

		expect(result.conflicts).toEqual([]);
		expect(objectOf(result.doc, "spec")).toMatchObject({
			fill: "#ffffff",
			height: objectOf(theirs, "spec")?.height,
		});
	});

	it("puts a paragraph the person took out of the flow where the person put it, though the file rewrote it inside", () => {
		const base = settledDoc([
			flow([paragraph("top", "Intro"), paragraph("bottom", "Details")]),
		]);
		const mine = editedDoc(base, (root) => {
			const [taken] = childrenOf(root).splice(1, 1);
			root.push({ ...taken, x: 600, y: 300 });
		});
		const theirs = editedDoc(base, (root) => {
			childrenOf(root)[1].text = "Details, revised";
		});

		const result = merge(base, mine, theirs);

		expect(shapeOf(result.doc)).toEqual([["spec", ["top"]], "bottom"]);
		expect(objectOf(result.doc, "bottom")?.x).toBe(600);
		expect(objectOf(result.doc, "bottom")?.y).toBe(300);
	});

	it("puts a shape the person took out to an off-grid place on the grid a document stores, where the person put it", () => {
		const base = settledDoc([
			flow([paragraph("top", "Intro"), rect("tilted", 0, { rotation: 30 })]),
		]);
		const mine = editedDoc(base, (root) => {
			const [taken] = childrenOf(root).splice(1, 1);
			root.push({ ...taken, x: 600.123456, y: 300.654321 });
		});
		const theirs = editedDoc(base, (root) => {
			childrenOf(root)[1].fill = "#ff0000";
		});

		const result = merge(base, mine, theirs);

		const tilted = objectOf(result.doc, "tilted") as { x: number; y: number };
		expect(shapeOf(result.doc)).toEqual([["spec", ["top"]], "tilted"]);
		expect(tilted.x).toBe(roundDocCoordinate(600.123456));
		expect(tilted.y).toBe(roundDocCoordinate(300.654321));
	});

	it("leaves a shape taken out where the merge holds it when the distance is a float's tail", () => {
		const base = settledDoc([
			flow([paragraph("top", "Intro"), rect("plain", 0)]),
		]);
		// The merge compares a flow's child with its box at the origin, so a shape put a
		// float's tail off the origin has nowhere to go.
		const mine = editedDoc(base, (root) => {
			const [taken] = childrenOf(root).splice(1, 1);
			root.push({ ...taken, x: 1e-12, y: -1e-12 });
		});
		const theirs = editedDoc(base, (root) => {
			childrenOf(root)[1].fill = "#ff0000";
		});

		const result = merge(base, mine, theirs);

		expect(shapeOf(result.doc)).toEqual([["spec", ["top"]], "plain"]);
		expect(objectOf(result.doc, "plain")).toMatchObject({
			x: 0,
			y: 0,
			fill: "#ff0000",
		});
	});

	it("puts a group the person took out of the flow where the person put it, with the shape the file recoloured inside", () => {
		const base = settledDoc([
			flow([
				paragraph("top", "Intro"),
				group("g", [rect("a", 0), rect("b", 100)]),
			]),
		]);
		const mine = editedDoc(base, (root) => {
			const [taken] = childrenOf(root).splice(1, 1);
			const members = (taken as { children: Json[] }).children;
			for (const member of members) {
				member.x = (member.x as number) + 600;
				member.y = 300;
			}
			root.push(taken);
		});
		const theirs = editedDoc(base, (root) => {
			const members = (childrenOf(root)[1] as { children: Json[] }).children;
			members[1].fill = "#ff0000";
		});

		const result = merge(base, mine, theirs);

		expect(shapeOf(result.doc)).toEqual([
			["spec", ["top"]],
			["g", ["a", "b"]],
		]);
		expect(objectOf(result.doc, "b")?.fill).toBe("#ff0000");
		expect(objectOf(result.doc, "a")?.x).toBe(objectOf(mine, "a")?.x);
		expect(objectOf(result.doc, "b")?.x).toBe(objectOf(mine, "b")?.x);
		expect(objectOf(result.doc, "b")?.y).toBe(300);
	});

	it("puts a paragraph the file took out of the flow where the file put it, though the person rewrote it inside", () => {
		const base = settledDoc([
			flow([paragraph("top", "Intro"), paragraph("bottom", "Details")]),
		]);
		const mine = editedDoc(base, (root) => {
			childrenOf(root)[1].text = "Details, revised";
		});
		const theirs = editedDoc(base, (root) => {
			const [taken] = childrenOf(root).splice(1, 1);
			root.push({ ...taken, x: 600, y: 300 });
		});

		const result = merge(base, mine, theirs);

		expect(shapeOf(result.doc)).toEqual([["spec", ["top"]], "bottom"]);
		expect(objectOf(result.doc, "bottom")?.x).toBe(600);
		expect(objectOf(result.doc, "bottom")?.y).toBe(300);
	});

	it(
		"ends on parents the two sides nest into each other inside a flow, keeping every object",
		{ timeout: 2000 },
		() => {
			const shape = (id: string): Json => rect(id, 0);
			const base = doc([
				flow([
					group("X", [group("Y", [shape("L")]), shape("K")]),
					group("W", [shape("M")]),
				]),
			]);
			const mine = doc([
				flow([
					group("W", [
						shape("M"),
						group("Y", [shape("L"), group("X", [shape("K")])]),
					]),
				]),
			]);
			const theirs = doc([
				flow([
					group("X", [
						group("Y", [shape("L"), group("W", [shape("M")])]),
						shape("K"),
					]),
				]),
			]);

			const result = merge(base, mine, theirs);

			for (const id of ["X", "Y", "W", "K", "L", "M"]) {
				expect(objectOf(result.doc, id)).toBeDefined();
			}
		},
	);

	it("keeps a flow the person emptied, where a group would go", () => {
		const base = settledDoc([flow([paragraph("only", "Draft")]), rect("r")]);
		const mine = editedDoc(base, (root) => {
			childrenOf(root).splice(0, 1);
		});
		const theirs = editedDoc(base, (root) => {
			root[1].x = 300;
		});

		const result = merge(base, mine, theirs);

		expect(result.conflicts).toEqual([]);
		expect(shapeOf(result.doc)).toEqual([["spec", []], "r"]);
		// An empty flow is 2 * padding + 40 tall
		expect(objectOf(result.doc, "spec")?.height).toBe(88);
		expect(objectOf(result.doc, "r")?.x).toBe(300);
	});
});
