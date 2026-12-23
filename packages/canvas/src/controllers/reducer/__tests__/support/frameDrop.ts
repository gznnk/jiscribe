import type { CanvasDoc } from "@jiscribe/doc";
import type { Point } from "@jiscribe/geometry";

import { testReducerRegistries } from "./dispatch";
import { rectDoc } from "./fixtures";
import { docOf, frameDoc, insideFrame } from "./nestedCanvas";
import type { CanvasControllerState, CanvasDrag } from "../../../CanvasTypes";
import type { CanvasAction } from "../../CanvasActions";
import { createCanvasReducer } from "../../canvasReducer";

/** Two small rects that make a nested document's content 0..400 both ways. */
const contentCorners = (prefix: string): unknown[] => [
	rectDoc(`${prefix}-corner-1`, 0, 0),
	rectDoc(`${prefix}-corner-2`, 390, 390),
];

export const FRAME_1_RECT = { x: 0, y: 0, width: 200, height: 200 };
export const FRAME_2_RECT = { x: 300, y: 0, width: 100, height: 100 };

/**
 * Two canvases side by side: frame-1 draws its 400 x 400 document at half size,
 * frame-2 its own at a quarter. Seen from inside frame-1, that one's region is
 * 0..400 both ways and frame-2 lies at x 600..800, y 0..200, where a point
 * (x, y) is (2x - 1200, 2y) of frame-2's document.
 *
 * @param first - What frame-1 holds besides its corners, behind them
 * @param second - The same for frame-2
 * @param outer - Outer objects in front of both frames
 */
export const twoFramesDoc = (
	first: unknown[] = [],
	second: unknown[] = [],
	outer: unknown[] = [],
): CanvasDoc =>
	docOf(
		rectDoc("outer-1", 0, 250),
		frameDoc("frame-1", docOf(...first, ...contentCorners("a")), FRAME_1_RECT),
		frameDoc("frame-2", docOf(...second, ...contentCorners("b")), FRAME_2_RECT),
		...outer,
	);

type DragEventType = "dragStart" | "drag" | "dragEnd";

type DragMods = { shift?: boolean; alt?: boolean; ctrl?: boolean };

/** One event of a drag that was pressed on `targetId` at `press` and is at `at` now. */
export const dragEvent = (
	type: DragEventType,
	targetId: string,
	press: Point,
	at: Point,
	mods: DragMods = {},
): CanvasAction => {
	const delta = { x: at.x - press.x, y: at.y - press.y };
	return {
		type: "GESTURE",
		gesture: {
			type,
			button: 0,
			pointerType: "mouse",
			targetKind: "object",
			targetId,
			start: press,
			last: at,
			clientLast: at,
			delta,
			clientDelta: delta,
			mods: { shift: false, alt: false, ctrl: false, meta: false, ...mods },
		},
	} as unknown as CanvasAction;
};

const reducer = createCanvasReducer(testReducerRegistries);

/** applyActions without the freezing: mid-drag the objects are a copy-on-write view. */
export const runDrag = (
	state: CanvasControllerState,
	actions: CanvasAction[],
): CanvasControllerState => actions.reduce(reducer, state);

/** Pressed on `targetId` at `press`, moved to `at` and held there. */
export const dragTo = (
	state: CanvasControllerState,
	targetId: string,
	press: Point,
	at: Point,
	mods: DragMods = {},
): CanvasControllerState =>
	runDrag(state, [
		dragEvent("dragStart", targetId, press, press, mods),
		dragEvent("drag", targetId, press, at, mods),
	]);

/** `dragTo`, and released there. */
export const dragAndRelease = (
	state: CanvasControllerState,
	targetId: string,
	press: Point,
	at: Point,
	mods: DragMods = {},
): CanvasControllerState =>
	runDrag(dragTo(state, targetId, press, at, mods), [
		dragEvent("dragEnd", targetId, press, at, mods),
	]);

/** The open move drag; throws while there is none. */
export const moveDragOf = (
	state: CanvasControllerState,
): Extract<CanvasDrag, { kind: "move" }> => {
	if (state.drag?.kind !== "move") {
		throw new Error("no move drag is open");
	}
	return state.drag;
};

/** Inside frame-1 of `twoFramesDoc`. */
export const insideFirstOfTwo = (
	first: unknown[] = [],
	second: unknown[] = [],
	outer: unknown[] = [],
): CanvasControllerState => insideFrame(twoFramesDoc(first, second, outer));
