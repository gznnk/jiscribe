import { calcPolySegmentBezier } from "./calcPolySegmentBezier";
import { isCurvedPolySegment } from "./isCurvedPolySegment";
import { copyPolyVertex } from "../points/copyPolyVertex";
import { sliceCubicBezier } from "../points/sliceCubicBezier";
import type { Point } from "../types/Point";
import type { PolyVertex } from "../types/PolyVertex";

/** `point - origin`, the offset a handle stores. */
const offsetFrom = (point: Point, origin: Point): Point => ({
	x: point.x - origin.x,
	y: point.y - origin.y,
});

/**
 * Writes `offset` as the vertex's handle on `side`, unless the vertex held no
 * handle there and the offset is zero: a side that was straight stays without
 * the key.
 */
const writeSplitHandle = (
	vertex: PolyVertex,
	side: "handleIn" | "handleOut",
	offset: Point,
): void => {
	if (vertex[side] !== undefined || offset.x !== 0 || offset.y !== 0) {
		vertex[side] = offset;
	}
};

/**
 * The vertices of a poly shape with one more vertex inserted at `t` on segment
 * `segmentIndex`, placed so the outline keeps its shape. On a curved segment
 * (isCurvedPolySegment) the cubic is split in two at `t` (sliceCubicBezier):
 * the new vertex sits at the split point with the halves' inner control points
 * as its `handleIn` / `handleOut`, and the segment's own handles on its two ends
 * are shortened to the halves' outer control points. On a straight segment the
 * new vertex is a plain `{ x, y }` on the line and no other vertex changes.
 *
 * @param vertices - The shape's vertices in drawing order, handles and all, in
 *   world coordinates; never written to
 * @param segmentIndex - Index of the segment's first vertex; the closing
 *   segment of a closed shape is `vertices.length - 1`. One that is not a
 *   segment of the shape (negative, not an integer, past the last segment —
 *   `vertices.length - 1` on an open shape included — or any index with fewer
 *   than two vertices) returns `vertices` itself
 * @param t - Where to split. On a curved segment, the parameter of its cubic
 *   (calcPolySegmentBezier), not clamped: outside [0, 1] extrapolates along the
 *   same cubic, as sliceCubicBezier does. On a straight segment, the fraction of
 *   the way from its first vertex to its second
 * @param closed - Whether a segment also runs from the last vertex back to the
 *   first (a polygon), which makes `vertices.length - 1` a segment
 * @returns A new array, the new vertex at `segmentIndex + 1` (at the end for
 *   the closing segment). The segment's two ends are fresh copies
 *   (copyPolyVertex) where they change; their side of the segment keeps no key
 *   it did not have before when the split leaves it at a zero offset (the
 *   straight side of a segment only one handle bends). Every other vertex is
 *   the input's own object
 */
export const splitPolySegment = (
	vertices: readonly PolyVertex[],
	segmentIndex: number,
	t: number,
	closed: boolean,
): readonly PolyVertex[] => {
	const count = vertices.length;
	const segmentCount = closed ? count : count - 1;
	if (
		count < 2 ||
		!Number.isInteger(segmentIndex) ||
		segmentIndex < 0 ||
		segmentIndex >= segmentCount
	) {
		return vertices;
	}

	const toIndex = (segmentIndex + 1) % count;
	const from = vertices[segmentIndex];
	const to = vertices[toIndex];
	const splitVertices = [...vertices];

	if (!isCurvedPolySegment(from, to)) {
		splitVertices.splice(segmentIndex + 1, 0, {
			x: from.x + (to.x - from.x) * t,
			y: from.y + (to.y - from.y) * t,
		});
		return splitVertices;
	}

	const curve = calcPolySegmentBezier(from, to);
	const firstHalf = sliceCubicBezier(curve, 0, t);
	const secondHalf = sliceCubicBezier(curve, t, 1);
	const splitPoint = firstHalf.p3;

	const newFrom = copyPolyVertex(from);
	writeSplitHandle(newFrom, "handleOut", offsetFrom(firstHalf.control1, from));
	const newTo = copyPolyVertex(to);
	writeSplitHandle(newTo, "handleIn", offsetFrom(secondHalf.control2, to));

	splitVertices[segmentIndex] = newFrom;
	splitVertices[toIndex] = newTo;
	splitVertices.splice(segmentIndex + 1, 0, {
		x: splitPoint.x,
		y: splitPoint.y,
		handleIn: offsetFrom(firstHalf.control2, splitPoint),
		handleOut: offsetFrom(secondHalf.control1, splitPoint),
	});
	return splitVertices;
};
