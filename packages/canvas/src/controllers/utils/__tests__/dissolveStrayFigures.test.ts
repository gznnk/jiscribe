import type { CanvasDoc } from "@jiscribe/doc/model/canvas/CanvasDoc";
import { describe, expect, it } from "vitest";

import type { ObjectState } from "../../../states/objects/base/ObjectState";
import type { GroupState } from "../../../states/objects/primitives/group/GroupState";
import type { CanvasControllerState } from "../../CanvasTypes";
import { createTestState } from "../../reducer/__tests__/support/createTestState";
import { rectDoc } from "../../reducer/__tests__/support/fixtures";
import { createTestRegistries } from "../../registries/createCanvasRegistries";
import { selectionOf } from "../../selection/__tests__/support/selectionOf";
import { groupStructureSettleStep } from "../../settle/steps/groupStructureSettleStep";
import { createCowObjects } from "../cowObjects";
import { dissolveStrayFigures } from "../dissolveStrayFigures";

const registries = createTestRegistries();

const figureDoc = (id: string, children: unknown[]): unknown => ({
	id,
	type: "figure",
	x: 0,
	y: 0,
	width: 200,
	height: 100,
	children,
});

const groupDoc = (id: string, children: unknown[]): unknown => ({
	id,
	type: "group",
	children,
});

const flowDoc = (id: string, children: unknown[]): unknown => ({
	id,
	type: "flow",
	x: 0,
	y: 0,
	width: 248,
	children,
});

const docOf = (root: unknown[]): CanvasDoc =>
	({ version: 1, root }) as unknown as CanvasDoc;

/** The state before the edit: a rect at the root and an empty flow. */
const before = createTestState(
	docOf([rectDoc("r0", 0, 0), flowDoc("flow", [])]),
);

/** `before` with `root` loaded in its place, as a paste would leave it before settling. */
const pasted = (
	root: unknown[],
	overrides: Partial<CanvasControllerState> = {},
): CanvasControllerState => ({
	...createTestState(docOf(root)),
	history: before.history,
	...overrides,
});

const childIdsOf = (state: CanvasControllerState, id: string): string[] =>
	(state.objects[id] as GroupState).childIds;

describe("dissolveStrayFigures", () => {
	it("puts what a figure at the root holds in its place, where it lies", () => {
		const state = pasted([
			rectDoc("r0", 0, 0),
			figureDoc("fig", [rectDoc("a", 10, 10), rectDoc("b", 40, 10)]),
			flowDoc("flow", []),
		]);

		const settled = dissolveStrayFigures(state, before, registries);

		expect(settled.objects.fig).toBeUndefined();
		expect(settled.rootIds).toEqual(["r0", "a", "b", "flow"]);
		expect(settled.objects.a.parentId).toBeUndefined();
		expect(settled.objects.a).toMatchObject({ cx: 15, cy: 15 });
	});

	it("drops an empty figure, and dissolves one held by a stray one", () => {
		const state = pasted([
			figureDoc("empty", []),
			groupDoc("g", [
				figureDoc("outer", [figureDoc("inner", [rectDoc("a", 0, 0)])]),
				rectDoc("b", 50, 0),
			]),
		]);

		const settled = dissolveStrayFigures(state, before, registries);

		for (const id of ["empty", "outer", "inner"]) {
			expect(settled.objects[id]).toBeUndefined();
		}
		expect(settled.rootIds).toEqual(["g"]);
		expect(childIdsOf(settled, "g")).toEqual(["a", "b"]);
		expect(settled.objects.a.parentId).toBe("g");
	});

	it("leaves a figure in a flow, and returns the very state", () => {
		const state = pasted([
			flowDoc("flow", [figureDoc("fig", [rectDoc("a", 0, 0)])]),
		]);

		expect(dissolveStrayFigures(state, before, registries)).toBe(state);
	});

	it("moves the selection on to what a dissolved figure held", () => {
		const state = pasted(
			[
				rectDoc("r0", 0, 0),
				figureDoc("fig", [rectDoc("a", 10, 10), rectDoc("b", 40, 10)]),
				figureDoc("empty", []),
			],
			{ selection: selectionOf(["fig", "empty", "r0"]) },
		);

		const settled = dissolveStrayFigures(state, before, registries);

		expect(settled.selection).toEqual(selectionOf(["a", "b", "r0"]));
		expect(settled.multiSelectGroup).toBeDefined();
	});

	it("dissolves a figure written into a copy-on-write view", () => {
		const objects = createCowObjects(before.objects);
		const stray = pasted([figureDoc("fig", [rectDoc("a", 10, 10)])]);
		objects.fig = stray.objects.fig;
		objects.a = stray.objects.a;
		const state = {
			...before,
			objects,
			rootIds: [...before.rootIds, "fig"],
		};

		const settled = dissolveStrayFigures(state, before, registries);

		expect(settled.rootIds).toEqual(["r0", "flow", "a"]);
		expect(settled.objects.r0).toBe(before.objects.r0);
	});
});

describe("groupStructureSettleStep with a stray figure", () => {
	const context = {
		previousState: before,
		transitionResult: before,
		registries,
		forceRemeasure: false,
	};

	it("dissolves a group the dissolved figure leaves with one member, in the same pass", () => {
		const state = pasted([
			groupDoc("g", [figureDoc("fig", []), rectDoc("b", 50, 0)]),
		]);

		const settled = groupStructureSettleStep.settle(state, context);

		expect(settled.objects.fig).toBeUndefined();
		expect(settled.objects.g).toBeUndefined();
		expect(settled.rootIds).toEqual(["b"]);
		expect((settled.objects.b as ObjectState).parentId).toBeUndefined();
	});
});
