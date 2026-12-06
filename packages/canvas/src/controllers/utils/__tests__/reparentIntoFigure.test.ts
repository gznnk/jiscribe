import type { CanvasDoc } from "@jiscribe/doc/model/canvas/CanvasDoc";
import { describe, expect, it } from "vitest";

import type { FigureState } from "../../../states/objects/primitives/figure/FigureState";
import type { CanvasControllerState } from "../../CanvasTypes";
import { createTestState } from "../../reducer/__tests__/support/createTestState";
import { rectDoc } from "../../reducer/__tests__/support/fixtures";
import {
	collectCowChangedKeys,
	createCowObjects,
	isCowObjects,
} from "../cowObjects";
import { reparentIntoFigure } from "../reparentIntoFigure";

const figureDoc = (id: string, children: unknown[]) => ({
	id,
	type: "figure",
	x: 0,
	y: 0,
	width: 10,
	height: 100,
	children,
});

/**
 * Flow `f` holding the figures `a` (holding `s1` and `s2`) and `b` (empty); at the
 * root the rects `r1` and `r2`.
 */
const doc = {
	version: 1,
	root: [
		{
			id: "f",
			type: "flow",
			x: 0,
			y: 0,
			width: 300,
			children: [
				figureDoc("a", [rectDoc("s1", 40, 40, 20), rectDoc("s2", 80, 40, 20)]),
				figureDoc("b", []),
			],
		},
		rectDoc("r1", 400, 0, 40),
		rectDoc("r2", 500, 0, 40),
	],
} as unknown as CanvasDoc;

const state = createTestState(doc);
const childIdsOf = (result: CanvasControllerState, id: string) =>
	(result.objects[id] as FigureState).childIds;

describe("reparentIntoFigure", () => {
	it("puts top-level objects into a figure after what it holds, back to front", () => {
		const result = reparentIntoFigure(state, ["r2", "r1"], "a");

		expect(childIdsOf(result, "a")).toEqual(["s1", "s2", "r1", "r2"]);
		expect(result.rootIds).toEqual(["f"]);
		expect(result.objects.r1.parentId).toBe("a");
		expect(result.objects.r2.parentId).toBe("a");
	});

	it("takes objects a figure holds out to the end of the roots", () => {
		const result = reparentIntoFigure(state, ["s2", "s1"], null);

		expect(childIdsOf(result, "a")).toEqual([]);
		expect(result.rootIds).toEqual(["f", "r1", "r2", "s1", "s2"]);
		expect(result.objects.s1.parentId).toBeUndefined();
	});

	it("moves from one figure to another, and from the root and a figure at once", () => {
		const result = reparentIntoFigure(state, ["s2", "r1"], "b");

		expect(childIdsOf(result, "a")).toEqual(["s1"]);
		expect(childIdsOf(result, "b")).toEqual(["s2", "r1"]);
		expect(result.rootIds).toEqual(["f", "r2"]);
	});

	it("leaves one already in the target where it is in the order", () => {
		const result = reparentIntoFigure(state, ["s1", "r1"], "a");

		expect(childIdsOf(result, "a")).toEqual(["s1", "s2", "r1"]);
		expect(result.objects.s1).toBe(state.objects.s1);
	});

	it("hands the state back when nothing changes its holder", () => {
		expect(reparentIntoFigure(state, ["s1", "s2"], "a")).toBe(state);
		expect(reparentIntoFigure(state, ["r1"], null)).toBe(state);
		expect(reparentIntoFigure(state, [], "a")).toBe(state);
	});

	it("keeps each object's place in the world", () => {
		const result = reparentIntoFigure(state, ["r1"], "a");
		expect({ ...result.objects.r1, parentId: undefined }).toEqual({
			...state.objects.r1,
			parentId: undefined,
		});
	});

	it("writes a copy-on-write view through a new view, leaving the one it was given", () => {
		const view = createCowObjects(state.objects);
		view.r1 = { ...state.objects.r1 };
		const viewState = { ...state, objects: view };

		const result = reparentIntoFigure(viewState, ["r1"], "a");

		expect(isCowObjects(result.objects)).toBe(true);
		expect(result.objects).not.toBe(view);
		expect(view.r1.parentId).toBeUndefined();
		expect((view.a as FigureState).childIds).toEqual(["s1", "s2"]);
		expect(collectCowChangedKeys(result.objects, state.objects)).toEqual(
			new Set(["r1", "a"]),
		);
	});

	it("copies a plain record rather than writing into it", () => {
		const result = reparentIntoFigure(state, ["r1"], "a");

		expect(isCowObjects(result.objects)).toBe(false);
		expect(result.objects).not.toBe(state.objects);
		expect(state.objects.r1.parentId).toBeUndefined();
	});
});
