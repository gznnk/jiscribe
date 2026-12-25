import { describe, expect, it } from "vitest";

import type { CanvasDoc } from "../../../model/canvas/CanvasDoc";
import type { ObjectDoc } from "../../../model/objects/base/ObjectDoc";
import { docOps, emptyDoc } from "../../../ops/__tests__/support/docFixtures";
import { isSameJsonValue } from "../../json/isSameJsonValue";
import { diffCanvasDocs, type CanvasDocDiff } from "../diffCanvasDocs";
import { revertCanvasDocDiff } from "../revertCanvasDocDiff";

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

/** A page document holding these blocks */
const pageDoc = (blocks: unknown[], extra: Json = {}): CanvasDoc =>
	doc([{ type: "page", id: "page", ...extra, children: blocks }]);

/** Freezes a value and everything under it, so a write to it throws (test files are modules, so strict) */
const deepFreeze = <T>(value: T): T => {
	if (typeof value === "object" && value !== null && !Object.isFrozen(value)) {
		Object.freeze(value);
		for (const member of Object.values(value)) {
			deepFreeze(member);
		}
	}
	return value;
};

/**
 * Makes one write the way a tool does (a copy edited in place), then takes its
 * diff back off the result. Both documents are frozen first, so a revert that
 * writes to the document or to the diff's objects throws.
 */
const revertOneWrite = (
	beforeDoc: CanvasDoc,
	edit: (draftDoc: CanvasDoc) => void,
): { before: CanvasDoc; after: CanvasDoc; reverted: CanvasDoc } => {
	const afterDoc = structuredClone(beforeDoc);
	edit(afterDoc);
	deepFreeze(beforeDoc);
	deepFreeze(afterDoc);
	const reverted = revertCanvasDocDiff(
		afterDoc,
		diffCanvasDocs(beforeDoc, afterDoc),
	);
	return { before: beforeDoc, after: afterDoc, reverted };
};

const expectRoundTrip = (
	beforeDoc: CanvasDoc,
	edit: (draftDoc: CanvasDoc) => void,
): CanvasDocDiff => {
	const { before, after, reverted } = revertOneWrite(beforeDoc, edit);
	expect(reverted).toSatisfy((value: CanvasDoc) =>
		isSameJsonValue(value, before),
	);
	expect(reverted).toEqual(before);
	return diffCanvasDocs(before, after);
};

/** The ids of a document's tree, a container as `[id, [members]]` */
const outline = (value: CanvasDoc): unknown => {
	const walk = (members: readonly unknown[]): unknown[] =>
		members.map((member) => {
			const record = member as Json;
			return Array.isArray(record.children)
				? [record.id, walk(record.children)]
				: record.id;
		});
	return walk(value.root);
};

/** Four rects side by side, rect-1 to rect-4 */
const fourRects = (): CanvasDoc => {
	const created = emptyDoc();
	for (const x of [0, 200, 400, 600]) {
		docOps.addObject(created, "rect", { x, y: 0, width: 100, height: 100 });
	}
	return created;
};

describe("revertCanvasDocDiff: one doc-ops write taken back", () => {
	it("takes a grouping back (the group added, its members moved into it)", () => {
		const diff = expectRoundTrip(fourRects(), (draft) => {
			docOps.groupObjects(draft, ["rect-2", "rect-3"]);
		});
		expect(diff.added.map(({ id }) => id)).toEqual(["group-1"]);
		expect(diff.moved.map(({ id }) => id)).toEqual(["rect-2", "rect-3"]);
	});

	it("takes back objects added and grouped in one go (every one added)", () => {
		const diff = expectRoundTrip(fourRects(), (draft) => {
			const ids = docOps.addObjects(draft, [
				{ type: "rect", x: 0, y: 300, width: 50, height: 50 },
				{ type: "ellipse", x: 100, y: 300, width: 50, height: 50 },
			]);
			docOps.groupObjects(draft, ids);
		});
		expect(diff.added.map(({ id }) => id)).toEqual([
			"group-1",
			"rect-5",
			"ellipse-1",
		]);
		expect(diff.moved).toEqual([]);
	});

	it("takes back a group wrapped around every member of another (one added, one removed)", () => {
		const before = fourRects();
		docOps.groupObjects(before, ["rect-1", "rect-2"]);
		const diff = expectRoundTrip(before, (draft) => {
			docOps.groupObjects(draft, ["rect-1", "rect-2"]);
		});
		expect(diff.added.map(({ id }) => id)).toEqual(["group-2"]);
		expect(diff.removed.map(({ id }) => id)).toEqual(["group-1"]);
	});

	it("takes an ungrouping back", () => {
		const before = fourRects();
		docOps.groupObjects(before, ["rect-2", "rect-3"]);
		const diff = expectRoundTrip(before, (draft) => {
			docOps.dissolveGroup(draft, "group-1");
		});
		expect(diff.removed.map(({ id }) => id)).toEqual(["group-1"]);
	});

	it("takes back objects moved into a group and out of one", () => {
		const before = fourRects();
		docOps.groupObjects(before, ["rect-1", "rect-2"]);
		docOps.groupObjects(before, ["rect-3", "rect-4"]);
		expectRoundTrip(before, (draft) => {
			docOps.addObjectsToGroup(draft, "group-1", ["rect-3"]);
		});
		expectRoundTrip(before, (draft) => {
			docOps.removeObjectsFromGroup(draft, ["rect-1"]);
		});
	});

	it("takes back an object both changed and moved", () => {
		const before = fourRects();
		docOps.groupObjects(before, ["rect-1", "rect-2"]);
		const diff = expectRoundTrip(before, (draft) => {
			docOps.addObjectsToGroup(draft, "group-1", ["rect-4"]);
			docOps.setStyle(draft, ["rect-4"], { fill: "#ff0000" });
		});
		expect(diff.changed.map(({ id }) => id)).toEqual(["rect-4"]);
		expect(diff.moved.map(({ id }) => id)).toEqual(["rect-4"]);
	});

	it("puts a removed and a moved object back into one container in their earlier order", () => {
		// before: root [M, X, R, Y, G{Z, W}]; M goes into G and R is deleted
		const before = doc([
			rect("m"),
			rect("x"),
			rect("r"),
			rect("y"),
			group("g", [rect("z"), rect("w")]),
		]);
		const diff = expectRoundTrip(before, (draft) => {
			docOps.addObjectsToGroup(draft, "g", ["m"]);
			docOps.deleteObjects(draft, ["r"]);
		});
		expect(diff.moved.map(({ id }) => id)).toEqual(["m"]);
		expect(diff.removed.map(({ id }) => id)).toEqual(["r"]);
	});

	it("puts a container that moved back before what moved into it (removeObjectsFromGroup([G2, A]))", () => {
		// before: root [G1{G2{A, B, D}, C}] as group-2{group-1{rect-1, rect-2, rect-4}, rect-3}
		const before = fourRects();
		docOps.groupObjects(before, ["rect-1", "rect-2", "rect-4"]);
		docOps.groupObjects(before, ["group-1", "rect-3"]);
		expect(outline(before)).toEqual([
			["group-2", [["group-1", ["rect-1", "rect-2", "rect-4"]], "rect-3"]],
		]);
		const diff = expectRoundTrip(before, (draft) => {
			docOps.removeObjectsFromGroup(draft, ["group-1", "rect-1"]);
		});
		expect(
			diff.moved.map(({ id, beforeParentId, afterParentId }) => [
				id,
				beforeParentId,
				afterParentId,
			]),
		).toEqual([
			["rect-1", "group-1", "group-2"],
			["group-1", "group-2", null],
		]);
	});
});

describe("revertCanvasDocDiff: revert(after, diff(before, after)) is before", () => {
	const cases: { name: string; before: CanvasDoc; after: CanvasDoc }[] = [
		{
			name: "an object added",
			before: doc([rect("a")]),
			after: doc([rect("a"), rect("b")]),
		},
		{
			name: "a group removed with its members, a nested one included",
			before: doc([
				rect("a"),
				group("g", [rect("b"), group("h", [rect("c"), rect("d")])]),
				rect("e"),
			]),
			after: doc([rect("a"), rect("e")]),
		},
		{
			name: "a group added with its members",
			before: doc([rect("a")]),
			after: doc([group("g", [rect("b"), group("h", [rect("c")])]), rect("a")]),
		},
		{
			name: "keys changed, added and deleted",
			before: doc([rect("a", 0, { fill: "red", rotation: 10 })]),
			after: doc([rect("a", 5, { fill: "blue", stroke: "black" })]),
		},
		{
			name: "an object moved to another container, nested",
			before: doc([
				group("g", [rect("a"), group("h", [rect("b"), rect("c")])]),
				rect("d"),
			]),
			after: doc([
				group("g", [group("h", [rect("c")])]),
				rect("d"),
				rect("a"),
				rect("b", 0, { fill: "red" }),
			]),
		},
		{
			name: "members reordered, top level and nested",
			before: doc([
				rect("a"),
				group("g", [rect("b"), rect("c"), rect("d")]),
				rect("e"),
			]),
			after: doc([
				rect("e"),
				group("g", [rect("d"), rect("b"), rect("c")]),
				rect("a"),
			]),
		},
		{
			name: "document fields set, changed and deleted",
			before: doc([rect("a")], { background: "#fff", meta: { name: "x" } }),
			after: doc([rect("a")], { background: "#000", view: { padding: 10 } }),
		},
		{
			name: "a container on the earlier side only",
			before: doc([group("a", [rect("b")])]),
			after: doc([{ type: "rect", id: "a", x: 0, y: 0 }, rect("b")]),
		},
		{
			name: "a container on the later side only",
			before: doc([{ type: "rect", id: "a", x: 0, y: 0 }, rect("b")]),
			after: doc([group("a", [rect("b")])]),
		},
		{
			name: "everything at once",
			before: doc(
				[
					rect("a"),
					group("g", [rect("b"), rect("c")]),
					rect("d", 1, { fill: "red" }),
					group("h", [rect("e"), rect("f")]),
				],
				{ background: "#fff" },
			),
			after: doc([
				group("h", [rect("f"), rect("e"), rect("b")]),
				rect("d", 2),
				group("k", [rect("a"), rect("new")]),
			]),
		},
	];

	it.each(cases)("$name", ({ before, after }) => {
		deepFreeze(before);
		deepFreeze(after);
		const reverted = revertCanvasDocDiff(after, diffCanvasDocs(before, after));

		expect(isSameJsonValue(reverted, before)).toBe(true);
	});
});

describe("revertCanvasDocDiff: a document others changed since", () => {
	it("keeps a later change to an object the diff does not name", () => {
		const before = doc([rect("a"), rect("b")]);
		const after = doc([rect("a", 9), rect("b")]);
		const diff = diffCanvasDocs(before, after);
		const now = doc([rect("a", 9), rect("b", 0, { fill: "green" }), rect("c")]);

		expect(revertCanvasDocDiff(now, diff)).toEqual(
			doc([rect("a"), rect("b", 0, { fill: "green" }), rect("c")]),
		);
	});

	it("keeps the current value of a key the diff does not list", () => {
		const before = doc([rect("a", 0, { fill: "red" })]);
		const after = doc([rect("a", 0, { fill: "blue" })]);
		const diff = diffCanvasDocs(before, after);
		const now = doc([rect("a", 0, { fill: "blue", stroke: "black" })]);

		expect(revertCanvasDocDiff(now, diff)).toEqual(
			doc([rect("a", 0, { fill: "red", stroke: "black" })]),
		);
	});

	it("puts a removed object back at its earlier index among the members there now", () => {
		// before [a, r, b]; r deleted; then c added in front and b removed by others
		const diff = diffCanvasDocs(
			doc([rect("a"), rect("r"), rect("b")]),
			doc([rect("a"), rect("b")]),
		);

		expect(
			outline(revertCanvasDocDiff(doc([rect("c"), rect("a")]), diff)),
		).toEqual(["c", "r", "a"]);
		expect(outline(revertCanvasDocDiff(doc([rect("a")]), diff))).toEqual([
			"a",
			"r",
		]);
	});

	it("puts a removed object at the end when its index is past the members there now", () => {
		const diff = diffCanvasDocs(
			doc([rect("a"), rect("b"), rect("r")]),
			doc([rect("a"), rect("b")]),
		);

		expect(outline(revertCanvasDocDiff(doc([rect("a")]), diff))).toEqual([
			"a",
			"r",
		]);
	});

	it("puts a moved object back at its earlier index in a container others added to", () => {
		const diff = diffCanvasDocs(
			doc([group("g", [rect("a"), rect("m"), rect("b")])]),
			doc([group("g", [rect("a"), rect("b")]), rect("m")]),
		);
		const now = doc([group("g", [rect("c"), rect("a"), rect("b")]), rect("m")]);

		expect(outline(revertCanvasDocDiff(now, diff))).toEqual([
			["g", ["c", "m", "a", "b"]],
		]);
	});

	it("reorders only the members held on both sides, within the positions they hold now", () => {
		const diff = diffCanvasDocs(
			doc([rect("a"), rect("b"), rect("c")]),
			doc([rect("c"), rect("b"), rect("a")]),
		);
		const now = doc([rect("c"), rect("x"), rect("a"), rect("y")]);

		expect(outline(revertCanvasDocDiff(now, diff))).toEqual([
			"a",
			"x",
			"c",
			"y",
		]);
	});

	it("leaves a group the revert empties as it is", () => {
		const diff = diffCanvasDocs(
			doc([group("g", [rect("a"), rect("b")])]),
			doc([group("g", [rect("a"), rect("b"), rect("c")])]),
		);
		const now = doc([group("g", [rect("c")])]);

		expect(outline(revertCanvasDocDiff(now, diff))).toEqual([["g", []]]);
	});
});

describe("revertCanvasDocDiff: a page document", () => {
	/** A heading, two paragraphs of text and an item of a list */
	const fourParagraphs = (): CanvasDoc =>
		pageDoc([
			paragraph("p1", "Heading", { kind: "heading1" }),
			paragraph("p2", "second"),
			paragraph("p3", "third"),
			paragraph("p4", "item", { kind: "bullet", listLevel: 1 }),
		]);

	it("takes back a write to a paragraph, whichever it is", () => {
		expectRoundTrip(fourParagraphs(), (draft) => {
			docOps.setTexts(draft, [
				{ id: "p2", text: "rewritten" },
				{ id: "p4", text: "" },
			]);
		});
		expectRoundTrip(fourParagraphs(), (draft) => {
			docOps.setInlineTextStyle(draft, "p3", {
				match: "ir",
				fontWeight: "bold",
			});
		});
		expectRoundTrip(fourParagraphs(), (draft) => {
			docOps.setExtraProps(draft, "p4", { kind: "quote" });
		});
		expectRoundTrip(fourParagraphs(), (draft) => {
			docOps.setExtraProps(draft, "page", { headingNumbers: true });
		});
	});

	it("takes back paragraphs deleted and paragraphs put in another order", () => {
		expectRoundTrip(fourParagraphs(), (draft) => {
			docOps.deleteObjects(draft, ["p1", "p3"]);
		});
		expectRoundTrip(fourParagraphs(), (draft) => {
			docOps.deleteObjects(draft, ["p1", "p2", "p3", "p4"]);
		});
		expectRoundTrip(fourParagraphs(), (draft) => {
			docOps.reorderObjects(draft, ["p1", "p2"], "front");
		});
	});

	it("keeps what others did to the other paragraphs since", () => {
		const before = fourParagraphs();
		const after = structuredClone(before);
		docOps.setText(after, "p2", "written by the tool");
		docOps.deleteObjects(after, ["p3"]);
		const diff = diffCanvasDocs(before, after);
		const now = structuredClone(after);
		docOps.setText(now, "p1", "Heading by hand");
		docOps.reorderObjects(now, ["p4"], "back");

		const reverted = revertCanvasDocDiff(now, diff);

		expect(outline(reverted)).toEqual([["page", ["p4", "p1", "p3", "p2"]]]);
		expect(docOps.getText(reverted, "p1")).toBe("Heading by hand");
		expect(docOps.getText(reverted, "p2")).toBe("second");
		expect(docOps.getText(reverted, "p3")).toBe("third");
	});
});

describe("revertCanvasDocDiff: ids the document does not hold", () => {
	it("throws for a changed object that is not there", () => {
		const diff = diffCanvasDocs(doc([rect("a")]), doc([rect("a", 5)]));

		expect(() => revertCanvasDocDiff(doc([]), diff)).toThrow(
			'changed object "a" is not in the document',
		);
	});

	it("throws for a moved object that is not there", () => {
		const diff = diffCanvasDocs(
			doc([group("g", [rect("a"), rect("b")])]),
			doc([group("g", [rect("b")]), rect("a")]),
		);

		expect(() =>
			revertCanvasDocDiff(doc([group("g", [rect("b")])]), diff),
		).toThrow('moved object "a" is not in the document');
	});

	it("throws for a container something goes back into that is not there", () => {
		const diff = diffCanvasDocs(
			doc([group("g", [rect("a"), rect("b")])]),
			doc([group("g", [rect("b")])]),
		);

		expect(() => revertCanvasDocDiff(doc([rect("b")]), diff)).toThrow(
			'container "g" is not in the document',
		);
	});

	it("throws for a reordered container that is not there", () => {
		const diff = diffCanvasDocs(
			doc([group("g", [rect("a"), rect("b")])]),
			doc([group("g", [rect("b"), rect("a")])]),
		);

		expect(() => revertCanvasDocDiff(doc([]), diff)).toThrow(
			'container "g" is not in the document',
		);
	});

	it("skips an added object that is gone already", () => {
		const diff = diffCanvasDocs(doc([]), doc([rect("a")]));

		expect(revertCanvasDocDiff(doc([rect("b")]), diff)).toEqual(
			doc([rect("b")]),
		);
	});
});

describe("revertCanvasDocDiff: what it leaves alone", () => {
	it("changes neither the document nor the objects the diff holds", () => {
		const before = doc(
			[
				group("g", [rect("a"), rect("b")]),
				rect("c", 0, { fill: "red" }),
				group("h", [rect("d")]),
			],
			{ background: "#fff" },
		);
		const after = doc([
			group("g", [rect("b")]),
			rect("c", 0, { fill: "blue" }),
			rect("a"),
			rect("e"),
		]);
		const diff = diffCanvasDocs(before, after);
		const beforeJson = JSON.stringify(before);
		const afterJson = JSON.stringify(after);
		const diffJson = JSON.stringify(diff);

		const reverted = revertCanvasDocDiff(after, diff);

		expect(isSameJsonValue(reverted, before)).toBe(true);
		expect(JSON.stringify(before)).toBe(beforeJson);
		expect(JSON.stringify(after)).toBe(afterJson);
		expect(JSON.stringify(diff)).toBe(diffJson);
		// The group "h" came back as a copy with members of its own
		const restoredGroup = (reverted.root as ObjectDoc[]).find(
			(object) => object.id === "h",
		);
		expect(restoredGroup).not.toBe(before.root[2]);
	});
});
