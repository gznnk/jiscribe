import { describe, expect, it } from "vitest";

import {
	isFittedToFlowWidth,
	isFlowDoc,
	isPlacedByParent,
	listFlowDecidedFields,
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
