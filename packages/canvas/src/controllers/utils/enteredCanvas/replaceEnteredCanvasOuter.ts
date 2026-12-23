import {
	calcNestedCanvasFit,
	readTextMeasurementGeneration,
} from "@jiscribe/doc";
import { convertFrameToRect } from "@jiscribe/geometry";

import type { NestedCanvasState } from "../../../states/objects/primitives/canvas/NestedCanvasState";
import type { DocSnapshotSource, EnteredCanvas } from "../../CanvasTypes";

/**
 * The entered canvas with its outer document replaced under the person inside
 * it (an external sync, a history restore). The fit stays the one the person came
 * in at unless the frame's rect changed; it is then taken again from the new rect
 * and the content box that fit was taken from. A rect that gives scale 0 (a side of
 * 0) keeps the fit there was, so the person stays inside.
 *
 * @param enteredCanvas - What the person is inside of now
 * @param outer - The outer document to hold, measured under the current text
 *   measurement generation; it must hold `enteredCanvas.frameId` as a `canvas`
 */
export const replaceEnteredCanvasOuter = (
	enteredCanvas: EnteredCanvas,
	outer: DocSnapshotSource,
): EnteredCanvas => {
	const { frameId, contentBox } = enteredCanvas;
	const readFrameRect = (source: DocSnapshotSource) =>
		convertFrameToRect(source.objects[frameId] as NestedCanvasState);
	const previousRect = readFrameRect(enteredCanvas.outer);
	const rect = readFrameRect(outer);
	const isSameRect =
		rect.x === previousRect.x &&
		rect.y === previousRect.y &&
		rect.width === previousRect.width &&
		rect.height === previousRect.height;
	const refit = isSameRect
		? enteredCanvas.fit
		: calcNestedCanvasFit(rect, contentBox);
	return {
		frameId,
		contentBox,
		outer,
		outerTextMeasurementGeneration: readTextMeasurementGeneration(),
		fit: refit.scale === 0 ? enteredCanvas.fit : refit,
	};
};
