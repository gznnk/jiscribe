import type { CanvasDoc } from "@jiscribe/doc/model/canvas/CanvasDoc";
import type { Point } from "@jiscribe/geometry";
import { describe, expect, it } from "vitest";

import type { FlowState } from "../../states/objects/primitives/flow/FlowState";
import type { CanvasControllerState } from "../CanvasTypes";
import { createTestState } from "../reducer/__tests__/support/createTestState";
import type { CanvasAction } from "../reducer/CanvasActions";
import { createCanvasReducer } from "../reducer/canvasReducer";
import { createTestRegistries } from "../registries/createCanvasRegistries";

/**
 * Dragging a shape off the StencilLibrary into a flow, driven through the reducer
 * as the pointer would: where the settling puts the new child and what the release
 * records.
 */

const registries = createTestRegistries();
const reducer = createCanvasReducer(registries);

const FLOW = { x: 100, y: 100, width: 400, padding: 20, gap: 10 };

const rect = (id: string) => ({
	id,
	type: "rect",
	x: 0,
	y: 0,
	width: 100,
	height: 40,
});

/** flow-1 stacks rect-a and rect-b. */
const flowDoc = (): CanvasDoc =>
	({
		version: 1,
		root: [
			{
				id: "flow-1",
				type: "flow",
				...FLOW,
				children: [rect("rect-a"), rect("rect-b")],
			},
		],
	}) as unknown as CanvasDoc;

type Frame = { cx: number; cy: number; width: number; height: number };
const frameOf = (state: CanvasControllerState, id: string): Frame =>
	state.objects[id] as unknown as Frame;
const topOf = (state: CanvasControllerState, id: string): number =>
	frameOf(state, id).cy - frameOf(state, id).height / 2;
const leftOf = (state: CanvasControllerState, id: string): number =>
	frameOf(state, id).cx - frameOf(state, id).width / 2;
const childIdsOf = (state: CanvasControllerState, flowId: string): string[] =>
	(state.objects[flowId] as FlowState).childIds;

const START: Point = { x: 800, y: 800 };

const gesture = (
	type: "dragStart" | "drag" | "dragEnd",
	presetId: string,
	pointer: Point,
): CanvasAction =>
	({
		type: "GESTURE",
		gesture: {
			type,
			button: 0,
			pointerType: "mouse",
			targetKind: "menu",
			targetId: "stencil-library",
			targetAction: `item:${presetId}`,
			start: START,
			last: pointer,
			clientLast: pointer,
			delta: { x: pointer.x - START.x, y: pointer.y - START.y },
			clientDelta: { x: pointer.x - START.x, y: pointer.y - START.y },
			mods: { shift: false, alt: false, ctrl: false, meta: false },
		},
	}) as unknown as CanvasAction;

/** A drag off the library item `presetId`, released at `pointer`. */
const dropAt = (
	state: CanvasControllerState,
	presetId: string,
	pointer: Point,
): CanvasControllerState => {
	const started = reducer(state, gesture("dragStart", presetId, START));
	const held = reducer(started, gesture("drag", presetId, pointer));
	return reducer(held, gesture("dragEnd", presetId, pointer));
};

/** Between rect-a and rect-b: above rect-b's middle. */
const betweenAAndB = (state: CanvasControllerState): Point => ({
	x: 300,
	y: frameOf(state, "rect-b").cy - 5,
});

describe("a shape dragged off the StencilLibrary into a flow", () => {
	it("is stacked at the insertion line, the children after it moved down", () => {
		const state = createTestState(flowDoc());

		const released = dropAt(state, "rect", betweenAAndB(state));
		const [placedId] = released.selection.objectIds;

		expect(childIdsOf(released, "flow-1")).toEqual([
			"rect-a",
			placedId,
			"rect-b",
		]);
		expect(leftOf(released, placedId)).toBeCloseTo(FLOW.x + FLOW.padding, 9);
		expect(topOf(released, placedId)).toBeCloseTo(
			topOf(released, "rect-a") + frameOf(released, "rect-a").height + FLOW.gap,
			9,
		);
		expect(topOf(released, "rect-b")).toBeCloseTo(
			topOf(released, placedId) + frameOf(released, placedId).height + FLOW.gap,
			9,
		);
	});

	it("takes the flow's inner width when it is a text", () => {
		const state = createTestState(flowDoc());

		const released = dropAt(state, "text", betweenAAndB(state));
		const [placedId] = released.selection.objectIds;

		expect(released.objects[placedId]?.parentId).toBe("flow-1");
		expect(frameOf(released, placedId).width).toBeCloseTo(
			FLOW.width - 2 * FLOW.padding,
			9,
		);
	});

	it("grows the flow by its height and a gap", () => {
		const state = createTestState(flowDoc());

		const released = dropAt(state, "rect", betweenAAndB(state));
		const [placedId] = released.selection.objectIds;

		expect(frameOf(released, "flow-1").height).toBeCloseTo(
			frameOf(state, "flow-1").height +
				frameOf(released, placedId).height +
				FLOW.gap,
			9,
		);
	});

	it("records exactly one history entry", () => {
		const state = createTestState(flowDoc());

		const released = dropAt(state, "rect", betweenAAndB(state));

		expect(released.history.past).toHaveLength(state.history.past.length + 1);
		expect(released.commitVersion).toBe(state.commitVersion + 1);
	});
});
