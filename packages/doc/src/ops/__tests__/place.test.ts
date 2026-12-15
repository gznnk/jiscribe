import { describe, expect, it } from "vitest";

import { builtinObjectDocDefinitions } from "../../definitions/builtin/builtinObjectDocDefinitions";
import type { CanvasDoc } from "../../model/canvas/CanvasDoc";
import type { ObjectDoc } from "../../model/objects/base/ObjectDoc";
import type { ObjectDocDefinition } from "../../plugin/ObjectDocDefinition";
import { presetDefinitionsWithColumn } from "../../rules/tree/__tests__/support/columnDefinition";
import { createDocOps } from "../createDocOps";
import { DocOperationError } from "../errors";
import {
	docOps,
	emptyDoc,
	expectValid,
	readObject,
	twoConnectedRects,
	twoRects,
} from "./support/docFixtures";
import {
	fixedOvalDefinition,
	fixedTileDefinition,
} from "./support/pluginFixtures";

describe("setPosition / translateObjects", () => {
	it("moves a rect to an absolute top-left, one axis at a time", () => {
		const doc = emptyDoc();
		docOps.addObject(doc, "rect", { x: 10, y: 20, width: 100, height: 50 });

		docOps.setPosition(doc, "rect-1", { x: 400 });

		expect(readObject(doc, "rect-1")).toMatchObject({ x: 400, y: 20 });
	});

	it("moves a center-based ellipse by its bounding box", () => {
		const doc = emptyDoc();
		docOps.addObject(doc, "ellipse", {
			x: 0,
			y: 0,
			width: 160,
			height: 100,
		});

		docOps.setPosition(doc, "ellipse-1", { x: 100, y: 200 });

		// Top-left (100, 200) with a 160x100 box gives center (180, 250).
		expect(readObject(doc, "ellipse-1")).toMatchObject({ cx: 180, cy: 250 });
	});

	it("shifts a whole cluster without disturbing the gaps inside it", () => {
		const doc = twoConnectedRects();

		docOps.translateObjects(doc, ["rect-1", "rect-2"], 50, -20);

		expect(readObject(doc, "rect-1")).toMatchObject({ x: 50, y: -20 });
		expect(readObject(doc, "rect-2")).toMatchObject({ x: 350, y: -20 });
	});

	it("refuses a connector, which follows the objects it joins", () => {
		const doc = twoConnectedRects();

		expect(() => docOps.setPosition(doc, "connector-1", { x: 0 })).toThrow(
			/connector/,
		);
	});

	it("leaves the cluster untouched when one member cannot be moved", () => {
		const doc = twoConnectedRects();

		expect(() =>
			docOps.translateObjects(doc, ["rect-1", "connector-1"], 50, 0),
		).toThrow(DocOperationError);
		expect(readObject(doc, "rect-1")).toMatchObject({ x: 0 });
	});
});

describe("setPositions", () => {
	it("places each object at its own absolute top-left", () => {
		const doc = emptyDoc();
		docOps.addObject(doc, "rect", { x: 0, y: 0, width: 100, height: 100 });
		docOps.addObject(doc, "ellipse", { x: 0, y: 0, width: 100, height: 100 });

		docOps.setPositions(doc, [
			{ id: "rect-1", x: 400 },
			{ id: "ellipse-1", x: 10, y: 20 },
		]);

		// An omitted axis leaves that object where it was.
		expect(readObject(doc, "rect-1")).toMatchObject({ x: 400, y: 0 });
		expect(readObject(doc, "ellipse-1")).toMatchObject({ cx: 60, cy: 70 });
		expectValid(doc);
	});

	it("lets the last entry for a repeated id decide", () => {
		const doc = twoRects();

		docOps.setPositions(doc, [
			{ id: "rect-1", x: 100 },
			{ id: "rect-1", x: 200, y: 50 },
		]);

		expect(readObject(doc, "rect-1")).toMatchObject({ x: 200, y: 50 });
	});

	it("leaves the doc untouched when one entry cannot be positioned", () => {
		const doc = twoConnectedRects();
		const before = JSON.stringify(doc);

		expect(() =>
			docOps.setPositions(doc, [
				{ id: "rect-1", x: 50 },
				{ id: "connector-1", x: 50 },
			]),
		).toThrow(
			"entries[1] (connector-1): connector-1 is a connector: it follows the objects it joins, so move or resize those instead — the document was left unchanged",
		);
		expect(JSON.stringify(doc)).toBe(before);
	});

	it("leaves the doc untouched when an id is missing, naming every one at once", () => {
		const doc = twoRects();
		const before = JSON.stringify(doc);

		expect(() =>
			docOps.setPositions(doc, [
				{ id: "rect-1", x: 50 },
				{ id: "gone-1", x: 50 },
				{ id: "gone-2", x: 50 },
			]),
		).toThrow("object not found: gone-1, gone-2");
		expect(JSON.stringify(doc)).toBe(before);
	});

	it("is a no-op for an empty array", () => {
		const doc = twoRects();
		const before = JSON.stringify(doc);

		docOps.setPositions(doc, []);

		expect(JSON.stringify(doc)).toBe(before);
	});

	it("matches setPosition for a single entry", () => {
		const singleDoc = twoRects();
		docOps.setPosition(singleDoc, "rect-2", { x: 40, y: 80 });

		const batchDoc = twoRects();
		docOps.setPositions(batchDoc, [{ id: "rect-2", x: 40, y: 80 }]);

		expect(JSON.stringify(batchDoc)).toBe(JSON.stringify(singleDoc));
	});
});

describe("resizeObject", () => {
	it("resizes a rect around its top-left corner", () => {
		const doc = emptyDoc();
		docOps.addObject(doc, "rect", { x: 10, y: 20, width: 100, height: 50 });

		docOps.resizeObject(doc, "rect-1", { width: 300 });

		expect(readObject(doc, "rect-1")).toMatchObject({
			x: 10,
			y: 20,
			width: 300,
			height: 50,
		});
	});

	it("keeps an ellipse's top-left while changing its radii", () => {
		const doc = emptyDoc();
		docOps.addObject(doc, "ellipse", { x: 0, y: 0, width: 100, height: 100 });

		docOps.resizeObject(doc, "ellipse-1", { width: 200, height: 50 });

		expect(readObject(doc, "ellipse-1")).toMatchObject({
			cx: 100,
			cy: 25,
			rx: 100,
			ry: 25,
		});
	});

	it("scales a group's children so their gaps scale with the box", () => {
		const doc = emptyDoc();
		docOps.addObject(doc, "rect", { x: 0, y: 0, width: 100, height: 100 });
		docOps.addObject(doc, "rect", { x: 200, y: 0, width: 100, height: 100 });
		const { groupId } = docOps.groupObjects(doc, ["rect-1", "rect-2"]);

		docOps.resizeObject(doc, groupId, { width: 600 });

		expect(readObject(doc, "rect-1")).toMatchObject({ x: 0, width: 200 });
		expect(readObject(doc, "rect-2")).toMatchObject({ x: 400, width: 200 });
	});

	it("rejects a size that is not greater than 0", () => {
		const doc = emptyDoc();
		docOps.addObject(doc, "rect", { x: 0, y: 0 });

		expect(() => docOps.resizeObject(doc, "rect-1", { width: 0 })).toThrow(
			DocOperationError,
		);
	});
});

describe("resizeObjects", () => {
	it("gives each entry its own size and keeps the omitted axis per object", () => {
		const doc = emptyDoc();
		docOps.addObject(doc, "rect", { x: 0, y: 0, width: 100, height: 100 });
		docOps.addObject(doc, "rect", { x: 300, y: 0, width: 100, height: 40 });

		docOps.resizeObjects(doc, [
			{ id: "rect-1", width: 200 },
			{ id: "rect-2", width: 80, height: 60 },
		]);

		expect(readObject(doc, "rect-1")).toMatchObject({
			x: 0,
			y: 0,
			width: 200,
			height: 100,
		});
		expect(readObject(doc, "rect-2")).toMatchObject({
			x: 300,
			y: 0,
			width: 80,
			height: 60,
		});
		expectValid(doc);
	});

	it("leaves an entry naming neither axis as it is", () => {
		const doc = twoRects();
		const before = structuredClone(readObject(doc, "rect-1"));

		docOps.resizeObjects(doc, [{ id: "rect-1" }, { id: "rect-2", width: 50 }]);

		expect(readObject(doc, "rect-1")).toEqual(before);
		expect(readObject(doc, "rect-2")).toMatchObject({ width: 50 });
	});

	it("refuses an id given twice, leaving the doc untouched", () => {
		const doc = twoRects();
		const before = JSON.stringify(doc);

		expect(() =>
			docOps.resizeObjects(doc, [
				{ id: "rect-1", width: 200 },
				{ id: "rect-1", height: 50 },
			]),
		).toThrow(
			"rect-1: given more than once; put both axes of one object in a single entry",
		);
		expect(JSON.stringify(doc)).toBe(before);
	});

	it("refuses a group named together with a member, naming both and writing nothing", () => {
		const doc = twoRects();
		const { groupId } = docOps.groupObjects(doc, ["rect-1", "rect-2"]);
		const before = JSON.stringify(doc);

		expect(() =>
			docOps.resizeObjects(doc, [
				{ id: groupId, width: 400 },
				{ id: "rect-2", width: 50 },
			]),
		).toThrow(
			`rect-2 (inside ${groupId}): given together with a group holding it; resize the group or what it holds, not both`,
		);
		expect(JSON.stringify(doc)).toBe(before);
	});

	it("refuses a member nested two groups down, whichever comes first", () => {
		const doc = twoRects();
		docOps.addObject(doc, "rect", { x: 600, y: 0, width: 100, height: 100 });
		const { groupId: innerId } = docOps.groupObjects(doc, ["rect-1", "rect-2"]);
		const { groupId: outerId } = docOps.groupObjects(doc, [innerId, "rect-3"]);
		const before = JSON.stringify(doc);

		expect(() =>
			docOps.resizeObjects(doc, [
				{ id: "rect-1", height: 20 },
				{ id: outerId, width: 900 },
			]),
		).toThrow(`rect-1 (inside ${outerId}): given together with a group`);
		expect(JSON.stringify(doc)).toBe(before);
	});

	it("names every missing id at once, without an index", () => {
		const doc = twoRects();
		const before = JSON.stringify(doc);

		expect(() =>
			docOps.resizeObjects(doc, [
				{ id: "a", width: 10 },
				{ id: "rect-1", width: 10 },
				{ id: "b", width: 10 },
			]),
		).toThrow("object not found: a, b");
		expect(JSON.stringify(doc)).toBe(before);
	});

	it("leaves the doc untouched when one entry cannot be sized", () => {
		const doc = twoConnectedRects();
		const before = JSON.stringify(doc);

		expect(() =>
			docOps.resizeObjects(doc, [
				{ id: "rect-1", width: 20 },
				{ id: "connector-1", width: 20 },
			]),
		).toThrow(
			"entries[1] (connector-1): connector-1 is a connector: it follows the objects it joins, so move or resize those instead — the document was left unchanged",
		);
		expect(JSON.stringify(doc)).toBe(before);
	});

	it("leaves the doc untouched for a size that is not greater than 0", () => {
		const doc = twoRects();
		const before = JSON.stringify(doc);

		expect(() =>
			docOps.resizeObjects(doc, [
				{ id: "rect-1", width: 50 },
				{ id: "rect-2", height: 0 },
			]),
		).toThrow(
			"entries[1] (rect-2): rect-2 cannot be resized to 100x0: both sides must be greater than 0 — the document was left unchanged",
		);
		expect(JSON.stringify(doc)).toBe(before);
	});

	it("is a no-op for an empty array", () => {
		const doc = twoRects();
		const before = JSON.stringify(doc);

		docOps.resizeObjects(doc, []);

		expect(JSON.stringify(doc)).toBe(before);
	});

	it("matches resizeObject for a single entry", () => {
		const singleDoc = twoRects();
		docOps.resizeObject(singleDoc, "rect-2", { width: 250, height: 30 });

		const batchDoc = twoRects();
		docOps.resizeObjects(batchDoc, [{ id: "rect-2", width: 250, height: 30 }]);

		expect(JSON.stringify(batchDoc)).toBe(JSON.stringify(singleDoc));
	});
});

describe("setHeightMode", () => {
	it("drops the height, which is how the document says 'size this from the text'", () => {
		const doc = twoRects();

		docOps.setHeightMode(doc, ["rect-1"], { mode: "auto" });

		expect(readObject(doc, "rect-1")).not.toHaveProperty("height");
		expect(readObject(doc, "rect-1")).toMatchObject({ width: 100 });
		expectValid(doc);
	});

	it("writes the height back, which is how it stops following the text", () => {
		const doc = twoRects();
		docOps.setHeightMode(doc, ["rect-1"], { mode: "auto" });

		docOps.setHeightMode(doc, ["rect-1"], { mode: "fixed", height: 64 });

		expect(readObject(doc, "rect-1")).toMatchObject({ height: 64 });
		expectValid(doc);
	});

	it("switches every id given, leaving the rest alone", () => {
		const doc = twoRects();

		docOps.setHeightMode(doc, ["rect-1", "rect-2"], { mode: "auto" });

		expect(readObject(doc, "rect-1")).not.toHaveProperty("height");
		expect(readObject(doc, "rect-2")).not.toHaveProperty("height");
	});

	it("refuses a type that supports no text-derived height", () => {
		const doc = emptyDoc();
		docOps.addObject(doc, "rect", { x: 0, y: 0, width: 100, height: 50 });
		docOps.addObject(doc, "ellipse", { x: 200, y: 0, width: 100, height: 50 });
		const before = JSON.stringify(doc);

		expect(() =>
			docOps.setHeightMode(doc, ["rect-1", "ellipse-1"], { mode: "auto" }),
		).toThrow(
			'ids[1] (ellipse-1): ellipse-1 ("ellipse") does not support a text-derived height; only box shapes holding one body of text inside their box, and not opted out of it, do — the document was left unchanged',
		);
		expect(JSON.stringify(doc)).toBe(before);
	});

	it("refuses a fixed height that is not greater than 0", () => {
		const doc = twoRects();
		const before = JSON.stringify(doc);

		expect(() =>
			docOps.setHeightMode(doc, ["rect-1"], { mode: "fixed", height: 0 }),
		).toThrow("0 is not a height: a fixed height must be greater than 0");
		expect(JSON.stringify(doc)).toBe(before);
	});

	it("names every missing id at once, having written nothing", () => {
		const doc = twoRects();
		const before = JSON.stringify(doc);

		expect(() =>
			docOps.setHeightMode(doc, ["rect-1", "nope"], { mode: "auto" }),
		).toThrow(DocOperationError);
		expect(JSON.stringify(doc)).toBe(before);
	});

	it("is a no-op for an empty array", () => {
		const doc = twoRects();
		const before = JSON.stringify(doc);

		docOps.setHeightMode(doc, [], { mode: "auto" });

		expect(JSON.stringify(doc)).toBe(before);
	});
});

describe("setHeightMode: a type declaring no resize", () => {
	const rectDefinition =
		builtinObjectDocDefinitions.rect as ObjectDocDefinition;
	const unresizableRectOps = createDocOps({
		presetDefinitions: {
			...builtinObjectDocDefinitions,
			rect: {
				...rectDefinition,
				features: {
					...rectDefinition.features,
					transform: { turnAndFlip: true },
				},
			},
		},
	});

	it("is refused a fixed height, the doc left as it was", () => {
		const doc = emptyDoc();
		const id = unresizableRectOps.addObject(doc, "rect", {
			x: 0,
			y: 0,
			text: "label",
			autoHeight: true,
		});
		const before = JSON.stringify(doc);

		expect(() =>
			unresizableRectOps.setHeightMode(doc, [id], {
				mode: "fixed",
				height: 64,
			}),
		).toThrow(
			`ids[0] (${id}): ${id} ("rect") cannot be resized: its type is moved but never resized (list_types: transform.resize is false), so move it instead — the document was left unchanged`,
		);
		expect(JSON.stringify(doc)).toBe(before);
	});

	it("is refused 'auto' while it holds a height, which dropping would change", () => {
		const doc = emptyDoc();
		const id = unresizableRectOps.addObject(doc, "rect", {
			x: 0,
			y: 0,
			width: 100,
			height: 50,
			text: "label",
		});
		const before = JSON.stringify(doc);

		expect(() =>
			unresizableRectOps.setHeightMode(doc, [id], { mode: "auto" }),
		).toThrow(`${id} ("rect") cannot be resized`);
		expect(JSON.stringify(doc)).toBe(before);
	});

	it("passes 'auto' on a shape already following its text, writing nothing", () => {
		const doc = emptyDoc();
		const id = unresizableRectOps.addObject(doc, "rect", {
			x: 0,
			y: 0,
			text: "label",
			autoHeight: true,
		});
		const before = JSON.stringify(doc);

		unresizableRectOps.setHeightMode(doc, [id], { mode: "auto" });

		expect(JSON.stringify(doc)).toBe(before);
		expect(readObject(doc, id)).not.toHaveProperty("height");
	});
});

describe("objects measured from their points", () => {
	/** A polygon whose factory vertices are replaced by a plain 100x60 triangle. */
	const triangleDoc = (): CanvasDoc => {
		const doc = emptyDoc();
		docOps.addObject(doc, "polygon", { x: 0, y: 0 });
		readObject(doc, "polygon-1").points = [
			{ x: 10, y: 20 },
			{ x: 110, y: 20 },
			{ x: 60, y: 80 },
		];
		return doc;
	};

	it("move by shifting every vertex, measured from the box the points span", () => {
		const doc = triangleDoc();

		docOps.setPosition(doc, "polygon-1", { x: 100, y: 0 });

		expect(readObject(doc, "polygon-1").points).toEqual([
			{ x: 100, y: 0 },
			{ x: 200, y: 0 },
			{ x: 150, y: 60 },
		]);
		expectValid(doc);
	});

	it("resize about that box's top-left, which is a vertex only by chance", () => {
		const doc = triangleDoc();

		docOps.resizeObject(doc, "polygon-1", { width: 200, height: 120 });

		expect(readObject(doc, "polygon-1").points).toEqual([
			{ x: 10, y: 20 },
			{ x: 210, y: 20 },
			{ x: 110, y: 140 },
		]);
	});

	it("cannot be resized once flat on an axis, with nothing to scale up from", () => {
		const doc = triangleDoc();
		readObject(doc, "polygon-1").points = [
			{ x: 40, y: 0 },
			{ x: 40, y: 100 },
		];

		expect(() => docOps.resizeObject(doc, "polygon-1", { width: 80 })).toThrow(
			/zero-width or zero-height/,
		);
	});
});

describe("place: numbers that are not numbers", () => {
	// NaN and the infinities pass `typeof value === "number"` and fail every comparison,
	// so without an explicit guard they are written as a position or an extent and the
	// document only fails when it is next parsed.
	it.each([
		["NaN", Number.NaN],
		["Infinity", Number.POSITIVE_INFINITY],
		["-Infinity", Number.NEGATIVE_INFINITY],
	])(
		"setPosition refuses %s, leaving the object where it was",
		(_label, value) => {
			const doc = emptyDoc();
			docOps.addObject(doc, "rect", { x: 10, y: 20, width: 100, height: 50 });
			const before = structuredClone(doc.root);

			expect(() => docOps.setPosition(doc, "rect-1", { x: value })).toThrow(
				DocOperationError,
			);
			expect(doc.root).toEqual(before);
		},
	);

	it("translateObjects refuses a delta that is not finite", () => {
		const doc = emptyDoc();
		docOps.addObject(doc, "rect", { x: 10, y: 20 });
		const before = structuredClone(doc.root);

		expect(() =>
			docOps.translateObjects(doc, ["rect-1"], Number.NaN, 0),
		).toThrow(DocOperationError);
		expect(doc.root).toEqual(before);
	});

	it("resizeObject refuses an extent that is not finite", () => {
		const doc = emptyDoc();
		docOps.addObject(doc, "rect", { x: 0, y: 0, width: 100, height: 50 });
		const before = structuredClone(doc.root);

		expect(() =>
			docOps.resizeObject(doc, "rect-1", { width: Number.NaN }),
		).toThrow(DocOperationError);
		expect(() =>
			docOps.resizeObject(doc, "rect-1", {
				width: Number.POSITIVE_INFINITY,
			}),
		).toThrow(DocOperationError);
		expect(doc.root).toEqual(before);
	});
});

describe("place: a point-geometry shape", () => {
	// A text stores where it is drawn from and nothing about its size. Until the
	// bounds could be measured from its content it had no box, and every op that
	// works off one refused it: it could be created at a position and then never
	// moved, while the canvas moved it by dragging just fine.
	it("has a box measured from its content", () => {
		const doc = emptyDoc();
		const id = docOps.addObject(doc, "text", { x: 100, y: 200, text: "hello" });

		const bounds = docOps.getObjectBounds(doc, id);

		expect(bounds).toMatchObject({ x: 100, y: 200 });
		expect(bounds?.width).toBeGreaterThan(0);
		expect(bounds?.height).toBeGreaterThan(0);
	});

	it("moves to a stated position", () => {
		const doc = emptyDoc();
		const id = docOps.addObject(doc, "text", { x: 100, y: 200, text: "hello" });

		docOps.setPosition(doc, id, { x: 300, y: 400 });

		expect(readObject(doc, id)).toMatchObject({ x: 300, y: 400 });
		expectValid(doc);
	});

	it("moves by a delta", () => {
		const doc = emptyDoc();
		const id = docOps.addObject(doc, "text", { x: 100, y: 200, text: "hello" });

		docOps.translateObjects(doc, [id], 10, 20);

		expect(readObject(doc, id)).toMatchObject({ x: 110, y: 220 });
	});

	it("lines up with a shape that states its size", () => {
		const doc = emptyDoc();
		const textId = docOps.addObject(doc, "text", {
			x: 100,
			y: 200,
			text: "hi",
		});
		docOps.addObject(doc, "rect", { x: 0, y: 0, width: 100, height: 50 });

		docOps.alignObjects(doc, [textId, "rect-1"], "top");

		expect(readObject(doc, textId)).toMatchObject({ y: 0 });
	});

	it("contributes its measured box to a combined one", () => {
		const doc = emptyDoc();
		const textId = docOps.addObject(doc, "text", { x: 300, y: 0, text: "hi" });
		docOps.addObject(doc, "rect", { x: 0, y: 0, width: 100, height: 50 });

		const combined = docOps.getCombinedBounds(doc, [textId, "rect-1"]);

		// The text sits to the right of the rect, so the union has to reach past it
		expect(combined?.width).toBeGreaterThan(300);
	});

	// It reports a box and is placed by one, but nothing can write that box back:
	// scaleObject has no case for the geometry, so the op used to report success
	// and change nothing at all.
	it("refuses a resize instead of silently keeping its size", () => {
		const doc = emptyDoc();
		const id = docOps.addObject(doc, "text", { x: 100, y: 200, text: "hello" });

		expect(() => docOps.resizeObject(doc, id, { width: 300 })).toThrow(
			DocOperationError,
		);
		expect(() => docOps.resizeObject(doc, id, { width: 300 })).toThrow(
			/no size of its own to set/,
		);
	});

	it("has only its wrap width rewritten when it is a block text, and refuses a height", () => {
		const doc = emptyDoc();
		const id = docOps.addObject(doc, "text", {
			x: 10,
			y: 20,
			text: "body copy",
			textLayout: "block",
			width: 200,
		});

		docOps.resizeObject(doc, id, { width: 320 });

		expect(readObject(doc, id)).toMatchObject({ x: 10, y: 20, width: 320 });
		expect(readObject(doc, id)).not.toHaveProperty("height");
		expect(() =>
			docOps.resizeObject(doc, id, { width: 240, height: 80 }),
		).toThrow(/has no height of its own to set/);
		expect(readObject(doc, id).width).toBe(320);
		expectValid(doc);
	});

	// A group scale states a layout rather than any one shape's size, so it does
	// reach such a shape — and has to move it, or the shape sits at the old centre
	// while everything around it spreads out.
	it("keeps its size but follows the layout when its group is scaled", () => {
		const doc = emptyDoc();
		docOps.addObject(doc, "rect", { x: 0, y: 0, width: 100, height: 100 });
		const textId = docOps.addObject(doc, "text", {
			x: 200,
			y: 0,
			text: "hi",
		});
		const before = docOps.getObjectBounds(doc, textId);
		const { groupId } = docOps.groupObjects(doc, ["rect-1", textId]);
		const groupBefore = docOps.getObjectBounds(doc, groupId);

		docOps.resizeObject(doc, groupId, { width: groupBefore!.width * 2 });

		const after = docOps.getObjectBounds(doc, textId);
		// The box is the text's own either way: only where it sits changed.
		expect(after?.width).toBeCloseTo(before!.width, 6);
		expect(after?.height).toBeCloseTo(before!.height, 6);
		// Its centre lands where every other geometry's would — scaled about the
		// group's left edge, which is the rect's own x of 0.
		expect(after!.x + after!.width / 2).toBeCloseTo(
			(before!.x + before!.width / 2) * 2,
			6,
		);
		expectValid(doc);
	});

	it("rejects a batch it is named in, leaving every other id untouched", () => {
		const doc = emptyDoc();
		docOps.addObject(doc, "rect", { x: 0, y: 0, width: 100, height: 50 });
		const textId = docOps.addObject(doc, "text", { x: 300, y: 0, text: "hi" });

		expect(() =>
			docOps.resizeObjects(doc, [
				{ id: "rect-1", width: 200 },
				{ id: textId, width: 200 },
			]),
		).toThrow(/entries\[1\]/);

		expect(readObject(doc, "rect-1")).toMatchObject({ width: 100 });
	});
});

describe("place: a block text's wrap width", () => {
	/** A block text wrapping in 200px at (10, 20). */
	const blockTextDoc = (): { doc: CanvasDoc; id: string } => {
		const doc = emptyDoc();
		const id = docOps.addObject(doc, "text", {
			x: 10,
			y: 20,
			text: "body copy",
			textLayout: "block",
			width: 200,
		});
		return { doc, id };
	};

	it.each([0, -5])("refuses a wrap width of %d, writing nothing", (width) => {
		const { doc, id } = blockTextDoc();

		expect(() => docOps.resizeObject(doc, id, { width })).toThrow(
			`${id} cannot be resized to width ${width}: it must be greater than 0`,
		);
		expect(readObject(doc, id).width).toBe(200);
	});

	it("leaves a block text as it was for a resize naming no width", () => {
		const { doc, id } = blockTextDoc();
		const before = structuredClone(readObject(doc, id));

		docOps.resizeObject(doc, id, {});

		expect(readObject(doc, id)).toEqual(before);
	});

	it("leaves a block text as it was for a batch entry naming no width", () => {
		const { doc, id } = blockTextDoc();
		const before = structuredClone(readObject(doc, id));

		docOps.resizeObjects(doc, [{ id }]);

		expect(readObject(doc, id)).toEqual(before);
	});

	it("gives a block text the width of a batch, and refuses the batch for a height", () => {
		const { doc, id } = blockTextDoc();
		docOps.addObject(doc, "rect", { x: 300, y: 0, width: 100, height: 50 });

		docOps.resizeObjects(doc, [
			{ id: "rect-1", width: 260 },
			{ id, width: 260 },
		]);

		expect(readObject(doc, "rect-1")).toMatchObject({ width: 260, height: 50 });
		expect(readObject(doc, id)).toMatchObject({ x: 10, y: 20, width: 260 });
		expect(() =>
			docOps.resizeObjects(doc, [
				{ id: "rect-1", height: 80 },
				{ id, height: 80 },
			]),
		).toThrow(/entries\[1\].*has no height of its own to set/);
		expect(readObject(doc, "rect-1")).toMatchObject({ height: 50 });
		expectValid(doc);
	});
});

/** Column `col` holding rect `a` and an object of a type this instance does not know. */
const columnDoc = (): CanvasDoc =>
	({
		version: 1,
		root: [
			{
				id: "col",
				type: "column",
				x: 0,
				y: 0,
				children: [
					{ id: "a", type: "rect", x: 0, y: 0, width: 10, height: 10 },
					{ id: "u", type: "hexagram" },
				],
			},
		],
	}) as unknown as CanvasDoc;

const columnOps = createDocOps({
	presetDefinitions: presetDefinitionsWithColumn(true),
});

describe("resizeObjects: an object held by a type other than the group", () => {
	it("is not refused for being given with its holder, whose scale does not reach it", () => {
		expect(() =>
			columnOps.resizeObjects(columnDoc(), [
				{ id: "col", width: 20, height: 20 },
				{ id: "a", width: 20, height: 20 },
			]),
		).toThrow('col ("column") has no size of its own to set');
	});
});

// The canvas saves geometry rounded (FrameMapper, PolyMapper, TextMapper), so a person's
// save that leaves a moved or resized object alone writes back what the op wrote.
describe("place: numbers rounded as the canvas saves them", () => {
	/** A rect, an ellipse, a polygon and a label text, all on whole coordinates. */
	const fourShapesDoc = (): CanvasDoc => {
		const doc = emptyDoc();
		docOps.addObject(doc, "rect", { x: 0, y: 0, width: 100, height: 50 });
		docOps.addObject(doc, "ellipse", { x: 0, y: 100, width: 100, height: 50 });
		docOps.addObject(doc, "polygon", {
			x: 0,
			y: 0,
			points: [
				{ x: 0, y: 200 },
				{ x: 100, y: 200 },
				{ x: 50, y: 300 },
			],
		});
		docOps.addObject(doc, "text", { x: 0, y: 400, text: "label" });
		return doc;
	};

	it("rounds every geometry a translation writes", () => {
		const doc = fourShapesDoc();

		docOps.translateObjects(
			doc,
			["rect-1", "ellipse-1", "polygon-1", "text-1"],
			0.123456,
			0.000049,
		);

		expect(readObject(doc, "rect-1")).toMatchObject({ x: 0.1235, y: 0 });
		expect(readObject(doc, "ellipse-1")).toMatchObject({
			cx: 50.1235,
			cy: 125,
		});
		expect(readObject(doc, "polygon-1").points).toEqual([
			{ x: 0.1235, y: 200 },
			{ x: 100.1235, y: 200 },
			{ x: 50.1235, y: 300 },
		]);
		expect(readObject(doc, "text-1")).toMatchObject({ x: 0.1235, y: 400 });
		expectValid(doc);
	});

	it("rounds the corner setPositions writes", () => {
		const doc = fourShapesDoc();

		docOps.setPositions(doc, [{ id: "rect-1", x: 10.123456, y: 20.000049 }]);

		expect(readObject(doc, "rect-1")).toMatchObject({ x: 10.1235, y: 20 });
	});

	it("rounds the extents a resize writes", () => {
		const doc = fourShapesDoc();

		docOps.resizeObjects(doc, [
			{ id: "rect-1", width: 100.333333, height: 33.333333 },
			{ id: "ellipse-1", width: 33.333333 },
			{ id: "polygon-1", width: 33.333333 },
		]);

		expect(readObject(doc, "rect-1")).toMatchObject({
			width: 100.3333,
			height: 33.3333,
		});
		expect(readObject(doc, "ellipse-1")).toMatchObject({
			cx: 16.6667,
			rx: 16.6667,
		});
		expect(readObject(doc, "polygon-1").points).toEqual([
			{ x: 0, y: 200 },
			{ x: 33.3333, y: 200 },
			{ x: 16.6667, y: 300 },
		]);
		expectValid(doc);
	});

	it("rounds the width a block text wraps in", () => {
		const doc = emptyDoc();
		const id = docOps.addObject(doc, "text", {
			x: 10,
			y: 20,
			text: "body copy",
			textLayout: "block",
			width: 200,
		});

		docOps.resizeObject(doc, id, { width: 150.123456 });

		expect(readObject(doc, id).width).toBe(150.1235);
	});

	it("rounds the height a fixed height mode writes", () => {
		const doc = twoRects();

		docOps.setHeightMode(doc, ["rect-1"], {
			mode: "fixed",
			height: 64.123456,
		});

		expect(readObject(doc, "rect-1").height).toBe(64.1235);
	});

	it("rounds where a distribution leaves each object", () => {
		const doc = emptyDoc();
		for (const x of [0, 50, 100]) {
			docOps.addObject(doc, "rect", { x, y: 0, width: 10, height: 10 });
		}

		docOps.distributeObjects(
			doc,
			["rect-1", "rect-2", "rect-3"],
			"horizontal",
			10.333333,
		);

		expect(
			["rect-1", "rect-2", "rect-3"].map((id) => readObject(doc, id).x),
		).toEqual([0, 20.3333, 40.6667]);
	});
});

describe("place: a frame type declaring no resize", () => {
	const fixedOps = createDocOps({
		plugins: [
			{
				id: "fixed",
				objects: {
					"fixed-tile": fixedTileDefinition,
					"fixed-oval": fixedOvalDefinition,
				},
			},
		],
	});

	it("is refused a size, the doc left as it was", () => {
		const doc = emptyDoc();
		const id = fixedOps.addObject(doc, "fixed-tile", { x: 10, y: 20 });
		const before = structuredClone(doc);

		expect(() => fixedOps.resizeObject(doc, id, { width: 300 })).toThrow(
			`${id} ("fixed-tile") cannot be resized: its type is moved but never resized (list_types: transform.resize is false), so move it instead`,
		);
		expect(() => fixedOps.resizeObjects(doc, [{ id, height: 10 }])).toThrow(
			DocOperationError,
		);
		expect(doc).toEqual(before);
	});

	it("has its centre scaled and its size kept in a group resize", () => {
		const doc = emptyDoc();
		fixedOps.addObject(doc, "rect", { x: 0, y: 0, width: 100, height: 100 });
		const tileId = fixedOps.addObject(doc, "fixed-tile", { x: 200, y: 20 });
		doc.root.push({
			id: "oval-1",
			type: "fixed-oval",
			cx: 150,
			cy: 200,
			rx: 50,
			ry: 20,
		} as ObjectDoc);
		const { groupId } = fixedOps.groupObjects(doc, [
			"rect-1",
			tileId,
			"oval-1",
		]);

		// The group spans x 0..300 and y 0..220; doubling it about (0, 0) doubles
		// every centre: the tile's (250, 50) and the oval's (150, 200).
		fixedOps.resizeObject(doc, groupId, { width: 600, height: 440 });

		expect(readObject(doc, "rect-1")).toMatchObject({
			x: 0,
			y: 0,
			width: 200,
			height: 200,
		});
		expect(readObject(doc, tileId)).toMatchObject({
			x: 450,
			y: 70,
			width: 100,
			height: 60,
		});
		expect(readObject(doc, "oval-1")).toMatchObject({
			cx: 300,
			cy: 400,
			rx: 50,
			ry: 20,
		});
	});
});

describe("place: a frame type declaring no resize, rounded", () => {
	const fixedOps = createDocOps({
		plugins: [
			{
				id: "fixed",
				objects: {
					"fixed-tile": fixedTileDefinition,
					"fixed-oval": fixedOvalDefinition,
				},
			},
		],
	});

	it("writes the centre a group resize moves it to rounded as the canvas saves it", () => {
		const doc = emptyDoc();
		fixedOps.addObject(doc, "rect", { x: 0, y: 0, width: 100, height: 100 });
		const tileId = fixedOps.addObject(doc, "fixed-tile", { x: 200, y: 20 });
		doc.root.push({
			id: "oval-1",
			type: "fixed-oval",
			cx: 150,
			cy: 200,
			rx: 50,
			ry: 20,
		} as ObjectDoc);
		const { groupId } = fixedOps.groupObjects(doc, [
			"rect-1",
			tileId,
			"oval-1",
		]);

		// A third of the group's 300 x 220: every centre lands on a repeating decimal.
		fixedOps.resizeObject(doc, groupId, { width: 100, height: 220 / 3 });

		expect(readObject(doc, tileId)).toMatchObject({
			x: 33.3333,
			y: -13.3333,
			width: 100,
			height: 60,
		});
		expect(readObject(doc, "oval-1")).toMatchObject({
			cx: 50,
			cy: 66.6667,
			rx: 50,
			ry: 20,
		});
	});
});

describe("place: a block text of a type declaring no resize", () => {
	const textDefinition =
		builtinObjectDocDefinitions.text as ObjectDocDefinition;
	const unresizableTextOps = createDocOps({
		presetDefinitions: {
			...builtinObjectDocDefinitions,
			text: {
				...textDefinition,
				features: {
					...textDefinition.features,
					transform: { turnAndFlip: true },
				},
			},
		},
	});

	it("is refused its wrap width", () => {
		const doc = emptyDoc();
		const id = unresizableTextOps.addObject(doc, "text", {
			x: 10,
			y: 20,
			text: "body copy",
			textLayout: "block",
			width: 200,
		});

		expect(() =>
			unresizableTextOps.resizeObject(doc, id, { width: 300 }),
		).toThrow(`${id} ("text") has no size of its own to set`);
		expect(readObject(doc, id).width).toBe(200);
	});
});
