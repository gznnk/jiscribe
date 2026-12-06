import type { CanvasDoc } from "@jiscribe/doc/model/canvas/CanvasDoc";
import { describe, expect, it } from "vitest";

import { createTestState } from "../../reducer/__tests__/support/createTestState";
import { rectDoc } from "../../reducer/__tests__/support/fixtures";
import {
	collectFigureDropBoxes,
	collectFigureDropIds,
	followFigureDropTarget,
	isFigureDropType,
	pickFigureDropTarget,
	startFigureDropTarget,
} from "../figureDropTarget";

const figureDoc = (id: string, height: number, children: unknown[]) => ({
	id,
	type: "figure",
	x: 0,
	y: 0,
	width: 10,
	height,
	children,
});

const flowDoc = (id: string, x: number, children: unknown[]) => ({
	id,
	type: "flow",
	x,
	y: 0,
	width: 300,
	children,
});

/**
 * Flow `f` (at x 0) holding the figure `a` (100 high, holding `s1` and the group
 * `ga` of `ga1` and `ga2`), the figure `b` (50 high) and the text `t`; the flow `f2`
 * at x 1000 holding the figure `c`; at the root the rect `r`, the group `g` of `g1`
 * and `g2`, and the connector `link`. The default padding is 24 and the gap 16, so
 * `a` spans x 24..276, y 24..124 and `b` y 140..190.
 */
const doc = {
	version: 1,
	root: [
		flowDoc("f", 0, [
			figureDoc("a", 100, [
				rectDoc("s1", 40, 40, 20),
				{
					id: "ga",
					type: "group",
					children: [rectDoc("ga1", 80, 40, 20), rectDoc("ga2", 120, 40, 20)],
				},
			]),
			figureDoc("b", 50, []),
			{ id: "t", type: "text", x: 0, y: 0, text: "Below" },
		]),
		flowDoc("f2", 1000, [figureDoc("c", 60, [])]),
		rectDoc("r", 400, 0, 40),
		{
			id: "g",
			type: "group",
			children: [rectDoc("g1", 600, 0, 20), rectDoc("g2", 640, 0, 20)],
		},
		{
			id: "link",
			type: "connector",
			source: { owner: { id: "r" }, anchor: { kind: "center" } },
			target: { owner: { id: "g1" }, anchor: { kind: "center" } },
		},
	],
} as unknown as CanvasDoc;

const { objects, rootIds } = createTestState(doc);

describe("isFigureDropType", () => {
	it("refuses a connector, a flow and a figure, and takes anything else", () => {
		expect(isFigureDropType("connector")).toBe(false);
		expect(isFigureDropType("flow")).toBe(false);
		expect(isFigureDropType("figure")).toBe(false);
		expect(isFigureDropType("rect")).toBe(true);
		expect(isFigureDropType("group")).toBe(true);
		expect(isFigureDropType("text")).toBe(true);
	});
});

describe("collectFigureDropIds", () => {
	it("takes what sits directly at the root or directly in a figure, a group whole", () => {
		expect(collectFigureDropIds(["r", "g", "s1", "ga"], objects)).toEqual([
			"r",
			"g",
			"s1",
			"ga",
		]);
	});

	it("leaves out a group's member, a connector, a flow, a figure and a flow's other child", () => {
		expect(
			collectFigureDropIds(["g1", "ga1", "link", "f", "a", "t"], objects),
		).toEqual([]);
	});

	it("leaves out a member whose group is selected too", () => {
		expect(collectFigureDropIds(["g", "g1"], objects)).toEqual(["g"]);
	});
});

describe("collectFigureDropBoxes", () => {
	it("lists every figure in the flows at the root, back to front, by its unturned box", () => {
		const boxes = collectFigureDropBoxes(objects, rootIds);
		expect(boxes.map(({ figureId }) => figureId)).toEqual(["a", "b", "c"]);
		expect(boxes[0].box).toEqual({
			left: 24,
			right: 276,
			top: 24,
			bottom: 124,
		});
		expect(boxes[1].box.top).toBe(140);
	});

	it("lists nothing for a document with no flow", () => {
		expect(collectFigureDropBoxes(objects, ["r", "g", "link"])).toEqual([]);
	});
});

describe("pickFigureDropTarget", () => {
	const boxes = [
		{ figureId: "back", box: { left: 0, right: 100, top: 0, bottom: 100 } },
		{ figureId: "front", box: { left: 50, right: 150, top: 0, bottom: 100 } },
	];

	it("picks the front-most box holding the point", () => {
		expect(pickFigureDropTarget({ x: 75, y: 50 }, boxes)).toBe("front");
		expect(pickFigureDropTarget({ x: 25, y: 50 }, boxes)).toBe("back");
	});

	it("counts an edge as inside, and answers null outside every box", () => {
		expect(pickFigureDropTarget({ x: 0, y: 100 }, boxes)).toBe("back");
		expect(pickFigureDropTarget({ x: 151, y: 50 }, boxes)).toBeNull();
		expect(pickFigureDropTarget({ x: 75, y: 50 }, [])).toBeNull();
	});
});

describe("startFigureDropTarget / followFigureDropTarget", () => {
	it("starts on the figure under the first point and follows the point", () => {
		const started = startFigureDropTarget({ x: 100, y: 50 }, objects, rootIds);
		expect(started.figureId).toBe("a");

		const inB = followFigureDropTarget(started, { x: 100, y: 160 });
		expect(inB).toEqual({ boxes: started.boxes, figureId: "b" });
		expect(followFigureDropTarget(inB, { x: 500, y: 500 }).figureId).toBeNull();
	});

	it("hands the same target back while the figure stays the same", () => {
		const started = startFigureDropTarget({ x: 100, y: 50 }, objects, rootIds);
		expect(followFigureDropTarget(started, { x: 120, y: 60 })).toBe(started);
	});
});
