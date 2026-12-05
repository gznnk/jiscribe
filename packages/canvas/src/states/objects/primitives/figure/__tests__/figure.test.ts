import type { FigureDoc } from "@jiscribe/doc/model/objects/primitives/FigureDoc";
import { describe, expect, it } from "vitest";

import { figureToDoc, figureToState } from "../FigureMapper";
import { isFigureState } from "../FigureState";
import { isValidFigureState } from "../validateFigureState";

const figureDoc = (fields: Record<string, unknown> = {}): FigureDoc =>
	({
		id: "fig",
		type: "figure",
		x: 10,
		y: 20,
		width: 300,
		height: 120,
		children: [],
		...fields,
	}) as unknown as FigureDoc;

describe("figureToState / figureToDoc", () => {
	it("maps the box to an unturned frame floored at a height of 40, and back", () => {
		const state = figureToState(figureDoc({ fill: "#ffeeee" }));
		expect(state).toMatchObject({
			cx: 160,
			cy: 80,
			width: 300,
			height: 120,
			minHeight: 40,
			fill: "#ffeeee",
			childIds: [],
		});
		for (const key of ["rotation", "scaleX", "scaleY", "minWidth"]) {
			expect(state).not.toHaveProperty(key);
		}
		expect(figureToDoc(state)).toEqual(figureDoc({ fill: "#ffeeee" }));
	});

	it("drops a stray turn or flip, on load and on save", () => {
		const state = figureToState(figureDoc({ rotation: 30, flipX: true }));
		expect(state).not.toHaveProperty("rotation");
		expect(
			figureToDoc({ ...state, rotation: 30, scaleX: -1 } as typeof state),
		).toEqual(figureDoc());
	});
});

describe("isValidFigureState", () => {
	const valid = figureToState(figureDoc());

	it("accepts a figure holding nothing, or a border", () => {
		expect(isValidFigureState(valid)).toBe(true);
		expect(
			isValidFigureState({
				...valid,
				stroke: "auto",
				strokeWidth: 2,
				strokeDashType: "dotted",
			}),
		).toBe(true);
	});

	it.each([
		["a height under 40", { height: 39 }],
		["a minHeight other than 40", { minHeight: 10 }],
		["a minWidth", { minWidth: 10 }],
		["a width of 0", { width: 0 }],
		["a child id that is no string", { childIds: [1] }],
		["no child list", { childIds: undefined }],
	])("rejects %s", (_name, fields) => {
		expect(isValidFigureState({ ...valid, ...fields })).toBe(false);
	});
});

describe("isFigureState", () => {
	it("tells a figure by its type and its child list", () => {
		expect(isFigureState(figureToState(figureDoc()))).toBe(true);
		expect(isFigureState({ type: "figure" })).toBe(false);
		expect(isFigureState({ type: "group", childIds: [] })).toBe(false);
		expect(isFigureState(undefined)).toBe(false);
	});
});
