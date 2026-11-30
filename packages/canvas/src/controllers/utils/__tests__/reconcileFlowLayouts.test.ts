import type { CanvasDoc } from "@jiscribe/doc/model/canvas/CanvasDoc";
import { describe, expect, it } from "vitest";

import type { ObjectState } from "../../../states/objects/base/ObjectState";
import type { FlowState } from "../../../states/objects/primitives/flow/FlowState";
import type { TextState } from "../../../states/objects/primitives/text/TextState";
import type { CanvasControllerState } from "../../CanvasTypes";
import { createTestState } from "../../reducer/__tests__/support/createTestState";
import { createCanvasReducer } from "../../reducer/canvasReducer";
import { createTestRegistries } from "../../registries/createCanvasRegistries";
import { createCowObjects } from "../cowObjects";
import { reconcileFlowLayouts } from "../reconcileFlowLayouts";

const registries = createTestRegistries();
const { objectContentResizer } = registries;

const FLOW_TOP = 40;
const PADDING = 20;
const GAP = 12;

const flowDoc = (): CanvasDoc =>
	({
		version: 1,
		root: [
			{
				id: "flow-1",
				type: "flow",
				x: 80,
				y: FLOW_TOP,
				width: 400,
				padding: PADDING,
				gap: GAP,
				children: [
					{
						id: "text-1",
						type: "text",
						x: 0,
						y: 0,
						text: "First",
						fontSize: 16,
					},
					{ id: "rect-1", type: "rect", x: 0, y: 0, width: 100, height: 40 },
				],
			},
			{ id: "rect-outside", type: "rect", x: 600, y: 0, width: 10, height: 10 },
		],
	}) as unknown as CanvasDoc;

const topOf = (object: ObjectState): number => {
	const frame = object as unknown as { cy: number; height: number };
	return frame.cy - frame.height / 2;
};
const bottomOf = (object: ObjectState): number => {
	const frame = object as unknown as { cy: number; height: number };
	return frame.cy + frame.height / 2;
};

/** The state with one object replaced, as a transition writing it would leave it. */
const withObject = (
	state: CanvasControllerState,
	object: ObjectState,
): CanvasControllerState => ({
	...state,
	objects: { ...state.objects, [object.id]: object },
});

/** The paragraph's text replaced and the box measured again, the content pass's work. */
const withRetypedText = (
	state: CanvasControllerState,
	text: string,
): CanvasControllerState => {
	const paragraph = state.objects["text-1"] as TextState;
	const resizer = objectContentResizer.get("text");
	const retyped = {
		...paragraph,
		text: { body: { ...paragraph.text?.body, text } },
	};
	return withObject(state, resizer ? resizer(retyped, {}) : retyped);
};

describe("reconcileFlowLayouts", () => {
	it("hands back the same state when the objects did not change", () => {
		const state = createTestState(flowDoc());

		expect(reconcileFlowLayouts(state, state, objectContentResizer)).toBe(
			state,
		);
	});

	it("hands back the same state when what changed leaves every stack as it is", () => {
		const state = createTestState(flowDoc());
		const outside = state.objects["rect-outside"] as unknown as { cx: number };
		const moved = withObject(state, {
			...state.objects["rect-outside"],
			cx: outside.cx + 50,
		} as ObjectState);
		const restyled = withObject(state, {
			...state.objects["rect-1"],
			fill: "#ff0000",
		} as ObjectState);

		expect(reconcileFlowLayouts(moved, state, objectContentResizer)).toBe(
			moved,
		);
		expect(reconcileFlowLayouts(restyled, state, objectContentResizer)).toBe(
			restyled,
		);
	});

	it("pushes what follows a paragraph down as the paragraph grows, and the flow with it", () => {
		const state = createTestState(flowDoc());
		const grown = withRetypedText(
			state,
			"First, now long enough to wrap onto a second line and then a third one in this column",
		);

		const settled = reconcileFlowLayouts(grown, state, objectContentResizer);

		const paragraph = settled.objects["text-1"];
		const rect = settled.objects["rect-1"];
		const flow = settled.objects["flow-1"] as FlowState;
		expect(bottomOf(paragraph)).toBeGreaterThan(
			bottomOf(state.objects["text-1"]),
		);
		expect(topOf(rect)).toBeCloseTo(bottomOf(paragraph) + GAP, 3);
		expect(bottomOf(flow)).toBeCloseTo(bottomOf(rect) + PADDING, 3);
		expect(topOf(flow)).toBeCloseTo(FLOW_TOP, 9);
		// Untouched by the restack.
		expect(settled.objects["rect-outside"]).toBe(state.objects["rect-outside"]);
	});

	it("keeps a copy-on-write view a view, so a drag frame stays narrowed", () => {
		const state = createTestState(flowDoc());
		const objects = createCowObjects(state.objects);
		const paragraph = state.objects["text-1"] as TextState;
		const resizer = objectContentResizer.get("text");
		const retyped = {
			...paragraph,
			text: {
				body: {
					...paragraph.text?.body,
					text: "First, now long enough to wrap onto a second line and then a third one",
				},
			},
		};
		objects["text-1"] = resizer ? resizer(retyped, {}) : retyped;

		const settled = reconcileFlowLayouts(
			{ ...state, objects },
			state,
			objectContentResizer,
		);

		expect(settled.objects).not.toBe(objects);
		expect(topOf(settled.objects["rect-1"])).toBeGreaterThan(
			topOf(state.objects["rect-1"]),
		);
	});

	it("restacks the flow a removed child sat in, read from the state it left", () => {
		const state = createTestState(flowDoc());
		const flow = state.objects["flow-1"] as FlowState;
		const { "text-1": _removed, ...remaining } = state.objects;
		const removed: CanvasControllerState = {
			...state,
			objects: {
				...remaining,
				"flow-1": { ...flow, childIds: ["rect-1"] } as FlowState,
			},
		};

		const settled = reconcileFlowLayouts(removed, state, objectContentResizer);

		expect(topOf(settled.objects["rect-1"])).toBeCloseTo(FLOW_TOP + PADDING, 9);
	});
});

describe("canvasReducer REMEASURE_TEXT with a flow", () => {
	it("restacks a flow around a paragraph a font arriving re-measures", () => {
		const canvasReducer = createCanvasReducer(registries);
		const state = createTestState(flowDoc());
		// What a paragraph measured under a fallback face looks like: a shorter box.
		const paragraph = state.objects["text-1"] as unknown as {
			cy: number;
			height: number;
		};
		const stale = withObject(state, {
			...state.objects["text-1"],
			cy: paragraph.cy - paragraph.height / 2 + 0.5,
			height: 1,
		} as ObjectState);
		const staleSettled = reconcileFlowLayouts(
			stale,
			state,
			objectContentResizer,
		);
		expect(topOf(staleSettled.objects["rect-1"])).toBeLessThan(
			topOf(state.objects["rect-1"]),
		);

		const remeasured = canvasReducer(staleSettled, { type: "REMEASURE_TEXT" });

		expect(topOf(remeasured.objects["rect-1"])).toBeCloseTo(
			topOf(state.objects["rect-1"]),
			9,
		);
		expect(remeasured.history).toBe(staleSettled.history);
		expect(remeasured.saveRequest).toBe(staleSettled.saveRequest);
	});
});
