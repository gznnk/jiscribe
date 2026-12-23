import type { Point } from "@jiscribe/geometry";
import {
	convertFrameToRect,
	convertRectToBoundingBox,
	isPointInBoundingBox,
} from "@jiscribe/geometry";

import type { NestedCanvasState } from "../../../../states/objects/primitives/canvas/NestedCanvasState";
import { isNestedCanvasState } from "../../../../states/objects/primitives/canvas/NestedCanvasState";
import type { DropFrame, EnteredCanvas } from "../../../CanvasTypes";
import { mapBoundsIntoFrame } from "../../../utils/enteredCanvas/mapBoundsIntoFrame";
import { sortObjectIdsByZOrder } from "../../../utils/tree/sortObjectIdsByZOrder";

/**
 * The canvas objects a move drag inside another one may drop into, for the whole
 * drag: those of the outer document, in a group or not, except the one being
 * edited, one with a side of 0 (its document has no space to map into), and one
 * the drag starts over, so that nudging a shape reaching out over it does not
 * hand it the shape.
 *
 * @param enteredCanvas - The canvas object being edited and the document around it
 * @param startPointer - Where the drag was pressed, in the space of the document
 *   being edited; on a frame's edge counts as over it
 * @returns Topmost first; empty when there is none
 */
export const collectDropFrames = (
	{ frameId: enteredFrameId, outer, fit }: EnteredCanvas,
	startPointer: Point,
): DropFrame[] => {
	const frameIds = Object.keys(outer.objects).filter(
		(id) => id !== enteredFrameId && isNestedCanvasState(outer.objects[id]),
	);
	return sortObjectIdsByZOrder(frameIds, outer.objects, outer.rootIds)
		.reverse()
		.flatMap((frameId) => {
			const frame = outer.objects[frameId] as NestedCanvasState;
			if (frame.width === 0 || frame.height === 0) {
				return [];
			}
			const bounds = mapBoundsIntoFrame(
				convertRectToBoundingBox(convertFrameToRect(frame)),
				fit,
			);
			return isPointInBoundingBox(startPointer, bounds)
				? []
				: [{ frameId, bounds }];
		});
};
