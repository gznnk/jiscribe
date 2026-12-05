import { describe, expect, it } from "vitest";

import type { ObjectState } from "../../../states/objects/base/ObjectState";
import { isTransformPropertyFree } from "../isTransformPropertyFree";
import {
	isSelectionPlacedByParent,
	readSelectionFreedom,
} from "../readSelectionFreedom";

/**
 * Flow `f` holding the text `t`, the rect `r`, the group `g` of `inner` and the figure
 * `fig` of `held`; `loose` at the root.
 */
const objects = {
	f: { id: "f", type: "flow", childIds: ["t", "r", "g", "fig"] },
	t: { id: "t", type: "text", parentId: "f" },
	r: { id: "r", type: "rect", parentId: "f" },
	g: { id: "g", type: "group", parentId: "f", childIds: ["inner"] },
	inner: { id: "inner", type: "rect", parentId: "g" },
	fig: { id: "fig", type: "figure", parentId: "f", childIds: ["held"] },
	held: { id: "held", type: "rect", parentId: "fig" },
	loose: { id: "loose", type: "rect" },
} as unknown as Record<string, ObjectState>;

const ALL = { moveX: true, moveY: true, resize: true, rotate: true };
const NONE = { moveX: false, moveY: false, resize: false, rotate: false };

describe("readSelectionFreedom", () => {
	it.each([
		["nothing", [], ALL],
		["the flow", ["f"], ALL],
		["a shape in a group in the flow", ["inner"], ALL],
		["a shape in a figure", ["held"], ALL],
		["a shape at the root", ["loose"], ALL],
		["a lone box child", ["r"], { ...ALL, moveY: false }],
		["a lone group child", ["g"], { ...ALL, moveY: false }],
		["a lone figure", ["fig"], { ...NONE, resize: true }],
		["a lone text child", ["t"], NONE],
		["two children", ["r", "g"], NONE],
		["a child and a shape at the root", ["r", "loose"], NONE],
	])("%s", (_name, ids, freedom) => {
		expect(readSelectionFreedom(ids, objects)).toEqual(freedom);
	});

	it("hands out one shared answer per reading", () => {
		expect(readSelectionFreedom(["r"], objects)).toBe(
			readSelectionFreedom(["g"], objects),
		);
		expect(readSelectionFreedom(["t"], objects)).toBe(
			readSelectionFreedom(["r", "g"], objects),
		);
		expect(readSelectionFreedom([], objects)).toBe(
			readSelectionFreedom(["loose"], objects),
		);
	});
});

describe("isSelectionPlacedByParent", () => {
	it("is true when any selected object is a flow's direct child", () => {
		expect(isSelectionPlacedByParent(["loose", "r"], objects)).toBe(true);
		expect(isSelectionPlacedByParent(["inner", "f", "loose"], objects)).toBe(
			false,
		);
	});
});

describe("isTransformPropertyFree", () => {
	const isFree = (
		ids: string[],
		property: "x" | "y" | "width" | "height" | "rotation",
	) =>
		isTransformPropertyFree(
			{ selection: { objectIds: ids, part: null }, objects },
			property,
		);

	it("leaves a figure its height alone, and what it holds everything", () => {
		expect(
			(["x", "y", "width", "height", "rotation"] as const).map((property) =>
				isFree(["fig"], property),
			),
		).toEqual([false, false, false, true, false]);
		expect(
			(["x", "y", "width", "height", "rotation"] as const).map((property) =>
				isFree(["held"], property),
			),
		).toEqual([true, true, true, true, true]);
	});
});
