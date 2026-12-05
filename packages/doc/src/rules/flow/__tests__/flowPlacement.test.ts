import { describe, expect, it } from "vitest";

import {
	isFittedToFlowWidth,
	isFlowDoc,
	isHeightDecidedByChildren,
	isPlacedByParent,
	listFlowDecidedFields,
	readParentDecidedPlacement,
} from "../flowPlacement";

const flow = { type: "flow", x: 0, y: 0, width: 400, children: [] };
const group = { type: "group", children: [] };

describe("isFlowDoc", () => {
	it("is true for a flow and false for a group and any other type", () => {
		expect(isFlowDoc(flow)).toBe(true);
		expect(isFlowDoc({ type: "flow" })).toBe(true);
		expect(isFlowDoc(group)).toBe(false);
		expect(isFlowDoc({ type: "text" })).toBe(false);
	});
});

describe("isPlacedByParent", () => {
	it("is true under a flow and false at the root, under a group and under any other type", () => {
		expect(isPlacedByParent(flow)).toBe(true);
		expect(isPlacedByParent(undefined)).toBe(false);
		expect(isPlacedByParent(group)).toBe(false);
		expect(isPlacedByParent({ type: "rect" })).toBe(false);
	});
});

describe("isFittedToFlowWidth", () => {
	it("is true for a text alone", () => {
		expect(isFittedToFlowWidth({ type: "text" })).toBe(true);
		expect(isFittedToFlowWidth({ type: "rect" })).toBe(false);
		expect(isFittedToFlowWidth({ type: "markdown" })).toBe(false);
	});
});

describe("readParentDecidedPlacement", () => {
	const nothing = { x: false, y: false, size: false, turn: false };
	const placeDown = { x: false, y: true, size: false, turn: false };
	const everything = { x: true, y: true, size: true, turn: true };

	it("decides nothing of an object at the root, in a group or in any other type", () => {
		expect(readParentDecidedPlacement({ type: "text" }, undefined)).toEqual(
			nothing,
		);
		expect(readParentDecidedPlacement({ type: "rect" }, group)).toEqual(
			nothing,
		);
		expect(
			readParentDecidedPlacement({ type: "text" }, { type: "rect" }),
		).toEqual(nothing);
	});

	it("decides the vertical place alone of a flow's box or figure child", () => {
		expect(readParentDecidedPlacement({ type: "rect" }, flow)).toEqual(
			placeDown,
		);
		expect(readParentDecidedPlacement(group, flow)).toEqual(placeDown);
	});

	it("decides everything of a flow's text child", () => {
		expect(readParentDecidedPlacement({ type: "text" }, flow)).toEqual(
			everything,
		);
	});

	it("hands out one shared frozen answer per reading", () => {
		expect(readParentDecidedPlacement({ type: "rect" }, flow)).toBe(
			readParentDecidedPlacement(group, flow),
		);
		expect(readParentDecidedPlacement({ type: "rect" }, undefined)).toBe(
			readParentDecidedPlacement({ type: "text" }, group),
		);
		expect(readParentDecidedPlacement({ type: "text" }, flow)).toBe(
			readParentDecidedPlacement({ type: "text", x: 1 }, flow),
		);
		expect(Object.isFrozen(readParentDecidedPlacement(group, flow))).toBe(true);
	});
});

describe("isHeightDecidedByChildren", () => {
	it("is true for a flow and false for a group and any other type", () => {
		expect(isHeightDecidedByChildren(flow)).toBe(true);
		expect(isHeightDecidedByChildren(group)).toBe(false);
		expect(isHeightDecidedByChildren({ type: "rect" })).toBe(false);
		expect(isHeightDecidedByChildren({ type: "text" })).toBe(false);
	});
});

describe("listFlowDecidedFields", () => {
	it("names a flow's height, wherever it sits", () => {
		expect(listFlowDecidedFields(flow, undefined)).toEqual(["height"]);
		expect(listFlowDecidedFields(flow, group)).toEqual(["height"]);
	});

	it("names a text child's place, width, layout and rotation", () => {
		expect(listFlowDecidedFields({ type: "text", x: 0, y: 0 }, flow)).toEqual([
			"x",
			"y",
			"width",
			"textLayout",
			"rotation",
		]);
	});

	it("names the vertical place of a box child: y, or an ellipse's cy", () => {
		expect(
			listFlowDecidedFields({ type: "rect", x: 0, y: 0, width: 1 }, flow),
		).toEqual(["y"]);
		expect(
			listFlowDecidedFields({ type: "ellipse", cx: 0, cy: 0, rx: 1 }, flow),
		).toEqual(["cy"]);
	});

	it("names nothing for a child moved whole: a group, a polyline, a polygon", () => {
		expect(listFlowDecidedFields(group, flow)).toEqual([]);
		expect(
			listFlowDecidedFields({ type: "polyline", points: [] }, flow),
		).toEqual([]);
		expect(
			listFlowDecidedFields({ type: "polygon", points: [] }, flow),
		).toEqual([]);
	});

	it("names nothing for an object at the root or in a group", () => {
		expect(listFlowDecidedFields({ type: "text", y: 0 }, undefined)).toEqual(
			[],
		);
		expect(listFlowDecidedFields({ type: "rect", y: 0 }, group)).toEqual([]);
	});
});
