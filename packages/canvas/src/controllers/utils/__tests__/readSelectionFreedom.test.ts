import { describe, expect, it } from "vitest";

import type { ObjectState } from "../../../states/objects/base/ObjectState";
import { isTransformPropertyFree } from "../isTransformPropertyFree";
import {
	isSelectionPlacedByParent,
	readSelectionFreedom,
} from "../readSelectionFreedom";

/**
 * Flow `f` holding the text `t` and the figure `fig`, which holds `held` and the group
 * `g` of `inner`; `loose` at the root.
 */
const objects = {
	f: { id: "f", type: "flow", childIds: ["t", "fig"] },
	t: { id: "t", type: "text", parentId: "f" },
	fig: { id: "fig", type: "figure", parentId: "f", childIds: ["held", "g"] },
	held: { id: "held", type: "rect", parentId: "fig" },
	g: { id: "g", type: "group", parentId: "fig", childIds: ["inner"] },
	inner: { id: "inner", type: "rect", parentId: "g" },
	loose: { id: "loose", type: "rect" },
} as unknown as Record<string, ObjectState>;

const ALL = { move: true, resize: true, rotate: true };
const NONE = { move: false, resize: false, rotate: false };

describe("readSelectionFreedom", () => {
	it.each([
		["nothing", [], ALL],
		["the flow", ["f"], ALL],
		["a shape in a figure", ["held"], ALL],
		["a group in a figure", ["g"], ALL],
		["a shape in a group in a figure", ["inner"], ALL],
		["two shapes in a figure", ["held", "g"], ALL],
		["a shape at the root", ["loose"], ALL],
		["a lone figure", ["fig"], { ...NONE, resize: true }],
		["a lone text child", ["t"], NONE],
		["two children", ["t", "fig"], NONE],
		["a child and a shape at the root", ["fig", "loose"], NONE],
	])("%s", (_name, ids, freedom) => {
		expect(readSelectionFreedom(ids, objects)).toEqual(freedom);
	});

	it("hands out one shared answer per reading", () => {
		expect(readSelectionFreedom(["t"], objects)).toBe(
			readSelectionFreedom(["t", "fig"], objects),
		);
		expect(readSelectionFreedom([], objects)).toBe(
			readSelectionFreedom(["loose"], objects),
		);
	});
});

describe("isSelectionPlacedByParent", () => {
	it("is true when any selected object is a flow's direct child", () => {
		expect(isSelectionPlacedByParent(["loose", "fig"], objects)).toBe(true);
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
