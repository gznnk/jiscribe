import { describe, it, expect } from "vitest";

import type { ObjectState } from "../../../../states/objects/base/ObjectState";
import { calculateGroupOrientedBounds } from "../../../../states/utils/calculateGroupOrientedBounds";
import type { CanvasControllerState } from "../../../CanvasTypes";
import { createTestRegistries } from "../../../registries/createCanvasRegistries";
import {
	collectCowChangedKeys,
	createCowObjects,
	isCowObjects,
} from "../../../utils/cowObjects";
import type { SettleContext } from "../../SettleStepTypes";
import { groupFrameSettleStep } from "../../steps/groupFrameSettleStep";
import { fitGroupFrames } from "../fitGroupFrames";

const rect = (
	id: string,
	cy: number,
	height: number,
	parentId?: string,
	extra: Record<string, unknown> = {},
): ObjectState =>
	({
		id,
		type: "rect",
		cx: 100,
		cy,
		width: 40,
		height,
		rotation: 0,
		scaleX: 1,
		scaleY: 1,
		parentId,
		...extra,
	}) as unknown as ObjectState;

const group = (
	id: string,
	childIds: string[],
	cy: number,
	height: number,
	parentId?: string,
	extra: Record<string, unknown> = {},
): ObjectState =>
	({
		id,
		type: "group",
		childIds,
		cx: 100,
		cy,
		width: 40,
		height,
		rotation: 0,
		scaleX: 1,
		scaleY: 1,
		parentId,
		...extra,
	}) as unknown as ObjectState;

const makeState = (
	objects: Record<string, ObjectState>,
	drag: unknown = null,
): CanvasControllerState =>
	({ objects, drag }) as unknown as CanvasControllerState;

const heightOf = (state: CanvasControllerState, id: string): number =>
	(state.objects[id] as unknown as { height: number }).height;

const cyOf = (state: CanvasControllerState, id: string): number =>
	(state.objects[id] as unknown as { cy: number }).cy;

/** g1 holding r1 and r2 at the same place, its frame fitting them (y 90..110). */
const fittedPair = () =>
	makeState({
		g1: group("g1", ["r1", "r2"], 100, 20),
		r1: rect("r1", 100, 20, "g1"),
		r2: rect("r2", 100, 20, "g1"),
	});

describe("fitGroupFrames", () => {
	it("the same objects map → returns the same reference", () => {
		const state = fittedPair();
		expect(fitGroupFrames(state, state.objects)).toBe(state);
	});

	it("a rewritten object outside any group → returns the same reference", () => {
		const previous = makeState({ r9: rect("r9", 100, 20) });
		const next = makeState({ r9: rect("r9", 100, 60) });
		expect(fitGroupFrames(next, previous.objects)).toBe(next);
	});

	it("a rewritten child → the group fits it", () => {
		const previous = fittedPair();
		const next = makeState({
			...previous.objects,
			r1: rect("r1", 120, 60, "g1"),
		});

		const result = fitGroupFrames(next, previous.objects);

		expect(heightOf(result, "g1")).toBe(60);
		expect(cyOf(result, "g1")).toBe(120);
		expect(heightOf(next, "g1")).toBe(20);
	});

	it("a rewritten child whose box stays → no group is rebuilt", () => {
		const previous = fittedPair();
		const next = makeState({
			...previous.objects,
			r1: rect("r1", 100, 20, "g1", { fill: "red" }),
		});

		expect(fitGroupFrames(next, previous.objects)).toBe(next);
	});

	it("a nested group → every frame from the child upward fits, the innermost first", () => {
		const previous = makeState({
			outer: group("outer", ["inner", "r3"], 100, 20),
			inner: group("inner", ["r1", "r2"], 100, 20, "outer"),
			r1: rect("r1", 100, 20, "inner"),
			r2: rect("r2", 100, 20, "inner"),
			r3: rect("r3", 100, 20, "outer"),
		});
		const next = makeState({
			...previous.objects,
			r1: rect("r1", 100, 80, "inner"),
		});

		const result = fitGroupFrames(next, previous.objects);

		expect(heightOf(result, "inner")).toBe(80);
		expect(heightOf(result, "outer")).toBe(80);
	});

	it("a group the change does not reach → is left as the same object", () => {
		const previous = makeState({
			...fittedPair().objects,
			g2: group("g2", ["r3", "r4"], 300, 20),
			r3: rect("r3", 300, 20, "g2"),
			r4: rect("r4", 300, 20, "g2"),
		});
		const next = makeState({
			...previous.objects,
			r1: rect("r1", 100, 60, "g1"),
		});

		const result = fitGroupFrames(next, previous.objects);

		expect(heightOf(result, "g1")).toBe(60);
		expect(result.objects.g2).toBe(previous.objects.g2);
	});

	it("a copy-on-write view → reads its overlay and hands back a view", () => {
		const previous = fittedPair();
		const objects = createCowObjects(previous.objects);
		objects.r1 = rect("r1", 100, 70, "g1");
		const next = makeState(objects);

		const result = fitGroupFrames(next, previous.objects);

		expect(heightOf(result, "g1")).toBe(70);
		expect(isCowObjects(result.objects)).toBe(true);
		expect(
			[
				...(collectCowChangedKeys(result.objects, previous.objects) ?? []),
			].sort(),
		).toEqual(["g1", "r1"]);
	});

	it("a child deleted → the group it left fits the rest", () => {
		const previous = makeState({
			g1: group("g1", ["r1", "r2", "r3"], 150, 120),
			r1: rect("r1", 100, 20, "g1"),
			r2: rect("r2", 100, 20, "g1"),
			r3: rect("r3", 200, 20, "g1"),
		});
		const next = makeState({
			g1: group("g1", ["r1", "r2"], 150, 120),
			r1: previous.objects.r1,
			r2: previous.objects.r2,
		});

		const result = fitGroupFrames(next, previous.objects);

		expect(heightOf(result, "g1")).toBe(20);
		expect(cyOf(result, "g1")).toBe(100);
	});

	it("a child deleted from a group its writer left listing it → found by its previous parent", () => {
		// The group keeps the same childIds array, so only the deleted child's
		// previous parentId names it.
		const childIds = ["r1", "r2", "r3"];
		const previous = makeState({
			g1: group("g1", childIds, 150, 120),
			r1: rect("r1", 100, 20, "g1"),
			r2: rect("r2", 100, 20, "g1"),
			r3: rect("r3", 200, 20, "g1"),
		});
		const next = makeState({
			g1: previous.objects.g1,
			r1: previous.objects.r1,
			r2: previous.objects.r2,
		});

		expect(heightOf(fitGroupFrames(next, previous.objects), "g1")).toBe(20);
	});

	it("a deleted child whose previous parent is gone too → the nearest previous ancestor still held fits", () => {
		const outerChildIds = ["inner", "r3"];
		const previous = makeState({
			outer: group("outer", outerChildIds, 150, 120),
			inner: group("inner", ["r1"], 200, 20, "outer"),
			r1: rect("r1", 200, 20, "inner"),
			r3: rect("r3", 100, 20, "outer"),
		});
		const next = makeState({
			outer: previous.objects.outer,
			r3: previous.objects.r3,
		});

		const result = fitGroupFrames(next, previous.objects);

		expect(heightOf(result, "outer")).toBe(20);
		expect(cyOf(result, "outer")).toBe(100);
	});

	it("a child moved out of its group to the root → the group fits the rest", () => {
		const previous = makeState({
			g1: group("g1", ["r1", "r2", "r3"], 150, 120),
			r1: rect("r1", 100, 20, "g1"),
			r2: rect("r2", 100, 20, "g1"),
			r3: rect("r3", 200, 20, "g1"),
		});
		const next = makeState({
			...previous.objects,
			g1: group("g1", ["r1", "r2"], 150, 120),
			r3: rect("r3", 200, 20),
		});

		const result = fitGroupFrames(next, previous.objects);

		expect(heightOf(result, "g1")).toBe(20);
		expect(cyOf(result, "g1")).toBe(100);
	});

	it("a root object moved into a group → the group grows to take it in", () => {
		const previous = makeState({
			...fittedPair().objects,
			r3: rect("r3", 200, 20),
		});
		const next = makeState({
			...previous.objects,
			g1: group("g1", ["r1", "r2", "r3"], 100, 20),
			r3: rect("r3", 200, 20, "g1"),
		});

		const result = fitGroupFrames(next, previous.objects);

		expect(heightOf(result, "g1")).toBe(120);
		expect(cyOf(result, "g1")).toBe(150);
	});

	it("a group that appears with a zero-size frame → is fitted to its children", () => {
		const next = makeState({
			g1: group("g1", ["r1", "r2"], 0, 0, undefined, { cx: 0, width: 0 }),
			r1: rect("r1", 100, 20, "g1"),
			r2: rect("r2", 200, 20, "g1"),
		});

		const result = fitGroupFrames(next, {});

		expect(heightOf(result, "g1")).toBe(120);
		expect(cyOf(result, "g1")).toBe(150);
	});

	it("a rotated group → is fitted in its own orientation", () => {
		const previous = makeState({
			g1: group("g1", ["r1", "r2"], 100, 20, undefined, { rotation: 30 }),
			r1: rect("r1", 100, 20, "g1"),
			r2: rect("r2", 160, 20, "g1"),
		});
		const next = makeState({
			...previous.objects,
			r2: rect("r2", 220, 20, "g1"),
		});

		const result = fitGroupFrames(next, previous.objects);

		const expected = calculateGroupOrientedBounds(next.objects, "g1");
		expect(result.objects.g1).toMatchObject({
			cx: expected?.cx,
			cy: expected?.cy,
			width: expected?.width,
			height: expected?.height,
			rotation: 30,
		});
	});

	it("a group emptied by its writer → keeps its previous frame", () => {
		const previous = makeState({
			g1: group("g1", ["r1"], 100, 20),
			r1: rect("r1", 100, 20, "g1"),
		});
		const next = makeState({
			g1: group("g1", [], 100, 20),
			r1: rect("r1", 100, 20),
		});

		const result = fitGroupFrames(next, previous.objects);

		expect(heightOf(result, "g1")).toBe(20);
		expect(cyOf(result, "g1")).toBe(100);
	});

	it("is idempotent: fitting its own result again returns it as is", () => {
		const previous = fittedPair();
		const next = makeState({
			...previous.objects,
			r1: rect("r1", 130, 50, "g1"),
		});

		const fitted = fitGroupFrames(next, previous.objects);

		expect(fitted).not.toBe(next);
		expect(fitGroupFrames(fitted, previous.objects)).toBe(fitted);
	});
});

describe("groupFrameSettleStep", () => {
	const registries = createTestRegistries();
	const contextOf = (
		previousState: CanvasControllerState,
		transitionResult: CanvasControllerState,
	): SettleContext => ({
		previousState,
		transitionResult,
		registries,
		forceRemeasure: false,
	});
	const openDrag = (startObjects: Record<string, ObjectState>) => ({
		kind: "move",
		startSnapshot: { objects: startObjects },
	});

	it("is the frame kind", () => {
		expect(groupFrameSettleStep.kind).toBe("frame");
	});

	it("mid-drag → leaves what the drag itself moved, fitting only what the steps before it rewrote", () => {
		const start = fittedPair();
		const dragged = makeState(
			{ ...start.objects, r1: rect("r1", 300, 20, "g1") },
			openDrag(start.objects),
		);
		const previousFrame = makeState(start.objects, dragged.drag);

		// Nothing rewritten since the transition's result: the drag's move waits.
		expect(
			groupFrameSettleStep.settle(dragged, contextOf(previousFrame, dragged)),
		).toBe(dragged);

		// A box an earlier step re-measured refits its group at once, around
		// where every child stands now (r1 at 290..310, r2 at 70..130).
		const remeasured = makeState(
			{ ...dragged.objects, r2: rect("r2", 100, 60, "g1") },
			dragged.drag,
		);
		const settled = groupFrameSettleStep.settle(
			remeasured,
			contextOf(previousFrame, dragged),
		);
		expect(heightOf(settled, "g1")).toBe(240);
		expect(cyOf(settled, "g1")).toBe(190);
	});

	it("on the release → fits against the objects the drag started from", () => {
		const start = fittedPair();
		const moved = { ...start.objects, r1: rect("r1", 300, 20, "g1") };
		// The release rewrote nothing the last frame had not.
		const lastFrame = makeState(moved, openDrag(start.objects));
		const released = makeState(moved);

		const settled = groupFrameSettleStep.settle(
			released,
			contextOf(lastFrame, released),
		);

		expect(cyOf(settled, "g1")).toBe(200);
		expect(heightOf(settled, "g1")).toBe(220);
	});

	it("with no drag → fits against the previous state", () => {
		const previous = fittedPair();
		const next = makeState({
			...previous.objects,
			r1: rect("r1", 120, 60, "g1"),
		});

		const settled = groupFrameSettleStep.settle(
			next,
			contextOf(previous, next),
		);

		expect(heightOf(settled, "g1")).toBe(60);
	});
});
