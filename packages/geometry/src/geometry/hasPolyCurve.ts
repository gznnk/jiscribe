import { isCurvedPolySegment } from "./isCurvedPolySegment";
import type { PolyVertex } from "../types/PolyVertex";

/**
 * Whether any segment of a poly shape is drawn as a curve
 * ({@link isCurvedPolySegment}). Only handles a segment uses are read: an open
 * line's first `handleIn` and last `handleOut` bend nothing, so a shape holding
 * only those, or only zero offsets, has no curve.
 *
 * @param vertices - The shape's vertices in drawing order; fewer than two hold
 *   no segment and answer false
 * @param closed - Whether a segment also runs from the last vertex back to the
 *   first (a polygon), which reads the last `handleOut` and the first `handleIn`
 */
export const hasPolyCurve = (
	vertices: readonly PolyVertex[],
	closed: boolean,
): boolean => {
	const count = vertices.length;
	if (count < 2) {
		return false;
	}
	for (let index = 0; index < count - 1; index++) {
		if (isCurvedPolySegment(vertices[index], vertices[index + 1])) {
			return true;
		}
	}
	return closed && isCurvedPolySegment(vertices[count - 1], vertices[0]);
};
