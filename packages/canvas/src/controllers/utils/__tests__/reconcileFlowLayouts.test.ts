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
import {
	readDraggedGroupBoxes,
	readDraggedGroupStart,
} from "../readDraggedGroupBoxes";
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

describe("reconcileFlowLayouts while a drag works inside a group the flow stacks", () => {
	const groupDoc = (): CanvasDoc =>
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
						{ id: "rect-1", type: "rect", x: 0, y: 0, width: 100, height: 40 },
						{
							id: "group-1",
							type: "group",
							children: [
								{
									id: "rect-2",
									type: "rect",
									x: 0,
									y: 0,
									width: 50,
									height: 40,
								},
								{
									id: "rect-3",
									type: "rect",
									x: 100,
									y: 0,
									width: 50,
									height: 40,
								},
							],
						},
						{ id: "rect-4", type: "rect", x: 0, y: 0, width: 100, height: 40 },
					],
				},
				{
					id: "group-root",
					type: "group",
					children: [
						{ id: "rect-5", type: "rect", x: 600, y: 0, width: 50, height: 40 },
						{ id: "rect-6", type: "rect", x: 700, y: 0, width: 50, height: 40 },
					],
				},
			],
		}) as unknown as CanvasDoc;

	/** The state at dragStart, `selectedId` being dragged by a move or a transform handle. */
	const dragStart = (
		selectedId: string,
		kind: "move" | "transform" = "move",
	): CanvasControllerState => {
		const state = createTestState(groupDoc(), {
			selection: { objectIds: [selectedId], part: null },
		});
		return {
			...state,
			drag: {
				kind,
				snapFeedback: null,
				axisLockFeedback: null,
				edgeScrollEnabled: false,
				startSnapshot: {
					objects: state.objects,
					keyPoints: {},
					snapCandidates: { x: [], y: [] },
					selection: state.selection,
					selectedIdsWithDescendants: new Set([selectedId]),
					multiSelectGroup: null,
					viewport: state.viewport,
				},
			},
		} as unknown as CanvasControllerState;
	};

	/** One drag frame: the start state with `id` moved by `delta`, as the move handler writes it. */
	const frame = (
		start: CanvasControllerState,
		id: string,
		delta: { x: number; y: number },
	): CanvasControllerState => {
		const objects = createCowObjects(start.objects);
		const moved = start.objects[id] as unknown as { cx: number; cy: number };
		objects[id] = {
			...start.objects[id],
			cx: moved.cx + delta.x,
			cy: moved.cy + delta.y,
		} as ObjectState;
		return { ...start, objects };
	};

	it("pushes what follows the group down as a shape in it is dragged down, the flow growing with it", () => {
		const start = dragStart("rect-2");
		const dragged = frame(start, "rect-2", { x: 0, y: 50 });

		const settled = reconcileFlowLayouts(dragged, start, objectContentResizer);

		// The move handler's own object, so the move preview keeps drawing it shifted
		// (pruneMovePreview drops what a pass after it rewrote).
		expect(settled.objects["rect-2"]).toBe(dragged.objects["rect-2"]);

		expect(topOf(settled.objects["rect-4"])).toBeCloseTo(
			topOf(start.objects["rect-4"]) + 50,
			9,
		);
		expect((settled.objects["flow-1"] as FlowState).height).toBeCloseTo(
			(start.objects["flow-1"] as FlowState).height + 50,
			9,
		);
		// Held where it began, and the dragged shape stays under the cursor.
		expect(settled.objects["group-1"]).toBe(start.objects["group-1"]);
		expect(topOf(settled.objects["rect-2"])).toBeCloseTo(
			topOf(start.objects["rect-2"]) + 50,
			9,
		);
	});

	it("moves nothing for a shape dragged above the group, neither the group nor what is stacked around it", () => {
		const start = dragStart("rect-2");
		const dragged = frame(start, "rect-2", { x: 0, y: -100 });

		const settled = reconcileFlowLayouts(dragged, start, objectContentResizer);

		expect(settled).toBe(dragged);
		for (const id of ["rect-1", "group-1", "rect-3", "rect-4", "flow-1"]) {
			expect(settled.objects[id]).toBe(start.objects[id]);
		}
	});

	it("hands back the previous frame's objects for a frame leaving the group as tall", () => {
		const start = dragStart("rect-2");
		const firstFrame = reconcileFlowLayouts(
			frame(start, "rect-2", { x: 0, y: 50 }),
			start,
			objectContentResizer,
		);

		const secondFrame = reconcileFlowLayouts(
			frame(start, "rect-2", { x: 30, y: 50 }),
			firstFrame,
			objectContentResizer,
		);

		expect(secondFrame.objects["rect-4"]).toBe(firstFrame.objects["rect-4"]);
		expect(secondFrame.objects["flow-1"]).toBe(firstFrame.objects["flow-1"]);
	});

	it("restacks what follows the group while a shape in it is resized taller by its handle", () => {
		const start = dragStart("rect-3", "transform");
		const rect3 = start.objects["rect-3"] as unknown as {
			cy: number;
			height: number;
		};
		const objects = createCowObjects(start.objects);
		// The bottom handle pulled 30 down: the top edge stays, the box grows.
		objects["rect-3"] = {
			...start.objects["rect-3"],
			height: rect3.height + 30,
			cy: rect3.cy + 15,
		} as ObjectState;

		const settled = reconcileFlowLayouts(
			{ ...start, objects },
			start,
			objectContentResizer,
		);

		expect(topOf(settled.objects["rect-4"])).toBeCloseTo(
			topOf(start.objects["rect-4"]) + 30,
			9,
		);
		expect((settled.objects["flow-1"] as FlowState).height).toBeCloseTo(
			(start.objects["flow-1"] as FlowState).height + 30,
			9,
		);
		expect(settled.objects["group-1"]).toBe(start.objects["group-1"]);
	});

	it("measures what the drag leaves in place once per drag, from the start state", () => {
		const start = dragStart("rect-2");
		const snapshot = (start.drag as NonNullable<typeof start.drag>)
			.startSnapshot;
		const firstFrame = frame(start, "rect-2", { x: 0, y: 50 });
		// Not something a drag does: a shape the drag leaves alone moved in the frame.
		// The measure taken at the start still stands for it.
		const strayFrame = frame(firstFrame, "rect-3", { x: 0, y: 500 });

		const firstBoxes = readDraggedGroupBoxes(firstFrame);
		const strayBoxes = readDraggedGroupBoxes(strayFrame);

		expect(strayBoxes?.get("group-1")).toEqual(firstBoxes?.get("group-1"));
		expect(readDraggedGroupStart(snapshot, "group-1", ["rect-2"])).toBe(
			readDraggedGroupStart(snapshot, "group-1", ["rect-2"]),
		);
	});

	it("leaves a drag inside a group at the root as it was", () => {
		const start = dragStart("rect-5");
		const dragged = frame(start, "rect-5", { x: 0, y: 50 });

		expect(reconcileFlowLayouts(dragged, start, objectContentResizer)).toBe(
			dragged,
		);
	});

	it("measures the group by its frame once the drag is over", () => {
		const start = dragStart("rect-2");
		const released = { ...frame(start, "rect-2", { x: 0, y: 50 }), drag: null };

		// The frame waits for the handler's dragEnd settling, so nothing restacks yet.
		expect(reconcileFlowLayouts(released, start, objectContentResizer)).toBe(
			released,
		);
	});
});
