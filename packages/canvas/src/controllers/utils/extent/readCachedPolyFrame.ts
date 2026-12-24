import type { ObjectFeatures } from "@jiscribe/doc";
import {
	calcOrientedFrameFromPoints,
	convertPointsToTransformedFrame,
} from "@jiscribe/geometry";
import type { Point, PolyVertex, TransformedFrame } from "@jiscribe/geometry";

import { readCachedPolyBoundsPoints } from "../../../states/utils/readCachedPolyBoundsPoints";

/** The last frame taken from each outline, and the angle it was taken at. */
const framesByOutline = new WeakMap<
	readonly Point[],
	{ rotationDeg: number; frame: TransformedFrame | null }
>();

/**
 * The frame a selected polygon or polyline is framed by: its outline
 * (readCachedPolyBoundsPoints, curves included) enclosed by the smallest frame turned
 * by `rotationDeg`, with no flips. The shape stores no angle; the angle is the
 * selection's (`CanvasControllerState.selectionPolyRotation`).
 *
 * The frame is kept per outline and angle, so the same `points` array read at
 * the same angle gives the same reference, which is what memoized controls
 * compare on. A write in place to `points` goes unnoticed
 * (readCachedPolyBoundsPoints).
 *
 * @param poly - A poly state; one without `features` is read open
 * @param rotationDeg - The frame's angle in degrees; 0 gives the axis-aligned
 *   bounding box of the outline
 * @returns null for a shape with no vertices
 */
export const readCachedPolyFrame = (
	poly: { points: readonly PolyVertex[]; features?: ObjectFeatures },
	rotationDeg: number,
): TransformedFrame | null => {
	const outline = readCachedPolyBoundsPoints(poly);
	const cached = framesByOutline.get(outline);
	if (cached !== undefined && cached.rotationDeg === rotationDeg) {
		return cached.frame;
	}
	// The axis-aligned case keeps convertPointsToTransformedFrame's own center
	// arithmetic, which the oriented one can differ from in the last bit.
	const frame =
		rotationDeg === 0
			? convertPointsToTransformedFrame([...outline])
			: calcOrientedFrameFromPoints([...outline], 1, 1, rotationDeg);
	framesByOutline.set(outline, { rotationDeg, frame });
	return frame;
};
