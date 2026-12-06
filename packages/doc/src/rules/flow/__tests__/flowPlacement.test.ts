import { describe, expect, it } from "vitest";

import {
	isFigureDoc,
	isFittedToFlowWidth,
	isFigureContentType,
	isFlowChildType,
	isFlowDoc,
	isHeightDecidedByChildren,
	isPlacedByParent,
	listFlowDecidedFields,
	readParentDecidedPlacement,
} from "../flowPlacement";

const flow = { type: "flow", x: 0, y: 0, width: 400, children: [] };
const group = { type: "group", children: [] };
const figure = {
	type: "figure",
	x: 0,
	y: 0,
	width: 352,
	height: 240,
	children: [],
};

describe("isFlowDoc", () => {
	it("is true for a flow and false for a group and any other type", () => {
		expect(isFlowDoc(flow)).toBe(true);
		expect(isFlowDoc({ type: "flow" })).toBe(true);
		expect(isFlowDoc(group)).toBe(false);
		expect(isFlowDoc({ type: "text" })).toBe(false);
	});
});

describe("isFigureDoc", () => {
	it("is true for a figure and false for a flow, a group and any other type", () => {
		expect(isFigureDoc(figure)).toBe(true);
		expect(isFigureDoc({ type: "figure" })).toBe(true);
		expect(isFigureDoc(flow)).toBe(false);
		expect(isFigureDoc(group)).toBe(false);
	});
});

describe("isPlacedByParent", () => {
	it("is true under a flow and false at the root, under a group and under any other type", () => {
		expect(isPlacedByParent(flow)).toBe(true);
		expect(isPlacedByParent(undefined)).toBe(false);
		expect(isPlacedByParent(group)).toBe(false);
		expect(isPlacedByParent({ type: "rect" })).toBe(false);
		expect(isPlacedByParent(figure)).toBe(false);
	});
});

describe("isFittedToFlowWidth", () => {
	it("is true for a text alone", () => {
		expect(isFittedToFlowWidth({ type: "text" })).toBe(true);
		expect(isFittedToFlowWidth({ type: "rect" })).toBe(false);
		expect(isFittedToFlowWidth({ type: "markdown" })).toBe(false);
		expect(isFittedToFlowWidth(figure)).toBe(false);
	});
});

describe("isFlowChildType", () => {
	it("is true for a text and a figure alone", () => {
		expect(isFlowChildType({ type: "text" })).toBe(true);
		expect(isFlowChildType(figure)).toBe(true);
		expect(isFlowChildType({ type: "rect" })).toBe(false);
		expect(isFlowChildType(group)).toBe(false);
		expect(isFlowChildType(flow)).toBe(false);
	});
});

describe("isFigureContentType", () => {
	it("is false for a connector, a flow and a figure alone", () => {
		expect(isFigureContentType({ type: "connector" })).toBe(false);
		expect(isFigureContentType(flow)).toBe(false);
		expect(isFigureContentType(figure)).toBe(false);
		expect(isFigureContentType({ type: "rect" })).toBe(true);
		expect(isFigureContentType({ type: "text" })).toBe(true);
		expect(isFigureContentType(group)).toBe(true);
		expect(isFigureContentType({ type: "unknown-type" })).toBe(true);
	});
});

describe("readParentDecidedPlacement", () => {
	const nothing = {
		x: false,
		y: false,
		width: false,
		height: false,
		turn: false,
	};
	const everything = {
		x: true,
		y: true,
		width: true,
		height: true,
		turn: true,
	};
	const allButHeight = {
		x: true,
		y: true,
		width: true,
		height: false,
		turn: true,
	};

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
		expect(readParentDecidedPlacement({ type: "rect" }, figure)).toEqual(
			nothing,
		);
	});

	it("decides nothing of a flow's child that is neither a text nor a figure, which no valid document holds", () => {
		expect(readParentDecidedPlacement({ type: "rect" }, flow)).toEqual(nothing);
		expect(readParentDecidedPlacement(group, flow)).toEqual(nothing);
	});

	it("decides everything of a flow's text child", () => {
		expect(readParentDecidedPlacement({ type: "text" }, flow)).toEqual(
			everything,
		);
	});

	it("decides everything but the height of a flow's figure child", () => {
		expect(readParentDecidedPlacement(figure, flow)).toEqual(allButHeight);
		expect(readParentDecidedPlacement(figure, undefined)).toEqual(nothing);
	});

	it("hands out one shared frozen answer per reading", () => {
		expect(readParentDecidedPlacement({ type: "rect" }, undefined)).toBe(
			readParentDecidedPlacement({ type: "text" }, group),
		);
		expect(readParentDecidedPlacement({ type: "text" }, flow)).toBe(
			readParentDecidedPlacement({ type: "text", x: 1 }, flow),
		);
		expect(readParentDecidedPlacement(figure, flow)).toBe(
			readParentDecidedPlacement({ type: "figure" }, flow),
		);
		expect(
			Object.isFrozen(readParentDecidedPlacement({ type: "text" }, flow)),
		).toBe(true);
		expect(Object.isFrozen(readParentDecidedPlacement(figure, flow))).toBe(
			true,
		);
	});
});

describe("isHeightDecidedByChildren", () => {
	it("is true for a flow and false for a group and any other type", () => {
		expect(isHeightDecidedByChildren(flow)).toBe(true);
		expect(isHeightDecidedByChildren(group)).toBe(false);
		expect(isHeightDecidedByChildren({ type: "rect" })).toBe(false);
		expect(isHeightDecidedByChildren({ type: "text" })).toBe(false);
		expect(isHeightDecidedByChildren(figure)).toBe(false);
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

	it("names a figure child's place and width, not its height, though it holds children", () => {
		expect(listFlowDecidedFields(figure, flow)).toEqual(["x", "y", "width"]);
	});

	it("names nothing for a figure outside a flow, nor for what a figure holds", () => {
		expect(listFlowDecidedFields(figure, undefined)).toEqual([]);
		expect(
			listFlowDecidedFields({ type: "rect", x: 0, y: 0, width: 1 }, figure),
		).toEqual([]);
	});

	it("names nothing for an object at the root or in a group", () => {
		expect(listFlowDecidedFields({ type: "text", y: 0 }, undefined)).toEqual(
			[],
		);
		expect(listFlowDecidedFields({ type: "rect", y: 0 }, group)).toEqual([]);
	});
});
