import type { CanvasDoc } from "@jiscribe/doc/model/canvas/CanvasDoc";
import { bench, describe } from "vitest";

import type { CanvasControllerState } from "../../CanvasTypes";
import { createTestRegistries } from "../../registries/createCanvasRegistries";
import type { CanvasAction } from "../CanvasActions";
import { createCanvasReducer } from "../canvasReducer";
import { createInitialControllerState } from "../createInitialControllerState";

const GROUP_COUNT = 100;
const SHAPES_PER_GROUP = 20;
const DRAGGED_ID = "s-0-0";

/** 2000 shapes, 100 groups of 20 laid out in a grid, plain records throughout. */
const buildDoc = (): CanvasDoc =>
	({
		version: 1,
		root: Array.from({ length: GROUP_COUNT }, (_, groupIndex) => ({
			id: `g-${groupIndex}`,
			type: "group",
			children: Array.from({ length: SHAPES_PER_GROUP }, (_, shapeIndex) => ({
				id: `s-${groupIndex}-${shapeIndex}`,
				type: "rect",
				x: groupIndex * 400 + shapeIndex * 15,
				y: shapeIndex * 15,
				width: 40,
				height: 40,
			})),
		})),
	}) as unknown as CanvasDoc;

const registries = createTestRegistries();
const reducer = createCanvasReducer(registries);
const loaded: CanvasControllerState = {
	...createInitialControllerState(buildDoc(), registries),
	selection: { objectIds: [DRAGGED_ID], part: null },
};

/** A drag gesture on the dragged shape, `dx` along x from where it started; Ctrl keeps snapping out of it. */
const dragAction = (
	type: "dragStart" | "drag" | "dragEnd",
	dx: number,
	targetId = DRAGGED_ID,
): CanvasAction =>
	({
		type: "GESTURE",
		gesture: {
			type,
			button: 0,
			pointerType: "mouse",
			targetKind: "object",
			targetId,
			start: { x: 20, y: 20 },
			last: { x: 20 + dx, y: 20 },
			clientLast: { x: 20 + dx, y: 20 },
			delta: { x: dx, y: 0 },
			clientDelta: { x: dx, y: 0 },
			mods: { shift: false, alt: false, ctrl: true, meta: false },
		},
	}) as unknown as CanvasAction;

const started = reducer(loaded, dragAction("dragStart", 5));
const dragged = reducer(started, dragAction("drag", 30));

// One transition each, the settling included, on a document where every shape
// sits in a group: what a frame, a release and a command cost end to end.
describe("canvasReducer: one transition on 2000 shapes in 100 groups", () => {
	let frameDx = 30;
	bench("a move-drag frame of a grouped shape", () => {
		frameDx = frameDx === 30 ? 31 : 30;
		reducer(dragged, dragAction("drag", frameDx));
	});

	bench("the release of that move drag", () => {
		reducer(dragged, dragAction("dragEnd", 30));
	});

	bench("a nudge of a grouped shape (command)", () => {
		reducer(loaded, { type: "COMMAND", commandId: "move-right" });
	});
});

const FLOW_CHILD_COUNT = 100;
const FLOW_ID = "flow";

/**
 * The grid of groups above, and a flow holding 100 texts and figures, alternating;
 * each figure holds a rect and a group of two.
 */
const buildFlowDoc = (): CanvasDoc =>
	({
		version: 1,
		root: [
			...buildDoc().root,
			{
				id: FLOW_ID,
				type: "flow",
				x: 0,
				y: 1000,
				width: 400,
				children: Array.from({ length: FLOW_CHILD_COUNT }, (_, index) =>
					index % 2 === 0
						? {
								id: `c-${index}`,
								type: "text",
								x: 0,
								y: 0,
								text: `Paragraph ${index}`,
							}
						: {
								id: `c-${index}`,
								type: "figure",
								x: 0,
								y: 0,
								width: 352,
								height: 80,
								children: [
									{
										id: `c-${index}-rect`,
										type: "rect",
										x: 24 + (index % 7) * 10,
										y: 10,
										width: 80,
										height: 40,
									},
									{
										id: `c-${index}-group`,
										type: "group",
										children: [0, 1].map((memberIndex) => ({
											id: `c-${index}-${memberIndex}`,
											type: "rect",
											x: 160 + memberIndex * 50,
											y: 10 + memberIndex * 10,
											width: 40,
											height: 40,
										})),
									},
								],
							},
				),
			},
		],
	}) as unknown as CanvasDoc;

const flowLoaded: CanvasControllerState = {
	...createInitialControllerState(buildFlowDoc(), registries),
	selection: { objectIds: [FLOW_ID], part: null },
};
const flowStarted = reducer(flowLoaded, dragAction("dragStart", 5, FLOW_ID));
const flowDragged = reducer(flowStarted, dragAction("drag", 30, FLOW_ID));

// The flow's placement step skips every move-drag frame and lays the flow out
// on the release, where its children have moved with it and nothing changes.
describe("canvasReducer: one transition on the grid and a flow of 100 children", () => {
	let frameDx = 30;
	bench("a move-drag frame of the flow", () => {
		frameDx = frameDx === 30 ? 31 : 30;
		reducer(flowDragged, dragAction("drag", frameDx, FLOW_ID));
	});

	bench("the release of that move drag", () => {
		reducer(flowDragged, dragAction("dragEnd", 30, FLOW_ID));
	});
});
