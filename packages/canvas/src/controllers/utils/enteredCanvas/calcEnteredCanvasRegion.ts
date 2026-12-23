import type { BoundingBox } from "@jiscribe/geometry";
import {
	convertFrameToRect,
	convertRectToBoundingBox,
} from "@jiscribe/geometry";

import { mapBoundsIntoFrame } from "./mapBoundsIntoFrame";
import type { NestedCanvasState } from "../../../states/objects/primitives/canvas/NestedCanvasState";
import type { EnteredCanvas } from "../../CanvasTypes";

/**
 * Where the frame of the canvas being edited lies, in its nested document's own
 * space. The nested document is not confined to it: an edit inside moves
 * neither the content nor this box to keep the two together.
 *
 * @param enteredCanvas - The frame's rect is read from `outer`, so an uncommitted
 *   or later edit inside never changes the answer
 */
export const calcEnteredCanvasRegion = ({
	frameId,
	outer,
	fit,
}: EnteredCanvas): BoundingBox =>
	mapBoundsIntoFrame(
		convertRectToBoundingBox(
			convertFrameToRect(outer.objects[frameId] as NestedCanvasState),
		),
		fit,
	);
