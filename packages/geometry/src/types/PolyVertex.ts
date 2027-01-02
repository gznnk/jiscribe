import type { Point } from "./Point";

/**
 * A vertex of a poly shape that may bend the segments meeting at it into cubic
 * Béziers. The segment from vertex A to vertex B runs from A through the control
 * points A + A.handleOut and B + B.handleIn to B; a handle left out counts as a
 * zero offset, and a segment with no non-zero handle on either side is straight.
 */
export type PolyVertex = Point & {
	/**
	 * Offset from the vertex to the control point of the segment arriving at it,
	 * in world units and axes (no rotation or flip applies to it).
	 */
	handleIn?: Point;
	/**
	 * Offset from the vertex to the control point of the segment leaving it, in
	 * world units and axes (no rotation or flip applies to it).
	 */
	handleOut?: Point;
};
