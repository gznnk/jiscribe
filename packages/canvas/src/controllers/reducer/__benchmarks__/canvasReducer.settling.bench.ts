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
): CanvasAction =>
	({
		type: "GESTURE",
		gesture: {
			type,
			button: 0,
			pointerType: "mouse",
			targetKind: "object",
			targetId: DRAGGED_ID,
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
