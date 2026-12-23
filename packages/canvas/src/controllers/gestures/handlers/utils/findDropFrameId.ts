import type { BoundingBox, Point } from "@jiscribe/geometry";
import { isPointInBoundingBox } from "@jiscribe/geometry";

import type { DropFrame } from "../../../CanvasTypes";

/**
 * The canvas object a move drag would drop into with the pointer where it is.
 * What else of the outer document lies over it does not matter: that is drawn
 * dimmed and takes no pointer.
 *
 * @param dropFrames - The candidates, topmost first (collectDropFrames)
 * @param enteredRegion - The region of the canvas object being edited
 *   (calcEnteredCanvasRegion), drawn over the candidates: a pointer in it or on
 *   its edge is over none of them
 * @param pointer - The pointer, in the same space as both
 * @returns The candidate's id, or undefined when the pointer is over none
 */
export const findDropFrameId = (
	dropFrames: readonly DropFrame[],
	enteredRegion: BoundingBox,
	pointer: Point,
): string | undefined =>
	isPointInBoundingBox(pointer, enteredRegion)
		? undefined
		: dropFrames.find(({ bounds }) => isPointInBoundingBox(pointer, bounds))
				?.frameId;
