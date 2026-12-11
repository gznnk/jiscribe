import { isCurvedPolySegment } from "../geometry/isCurvedPolySegment";
import type { Point } from "../types/Point";
import type { PolyVertex } from "../types/PolyVertex";

/** `vertex` moved by `offset`; the vertex itself where the handle is left out. */
const offsetFrom = (vertex: Point, offset: Point | undefined): Point => ({
	x: vertex.x + (offset?.x ?? 0),
	y: vertex.y + (offset?.y ?? 0),
});

/** Whether `point` lies on `end`, coordinate for coordinate. */
const liesOn = (point: Point, end: Point): boolean =>
	point.x === end.x && point.y === end.y;

/**
 * The tangent point of `end` on a curved end segment: its own control point,
 * else the neighbour's, else the neighbour itself, the first not lying on `end`.
 */
const calcCurvedEndTangentPoint = (
	end: Point,
	endHandle: Point | undefined,
	neighbour: Point,
	neighbourHandle: Point | undefined,
): Point => {
	const endControl = offsetFrom(end, endHandle);
	if (!liesOn(endControl, end)) {
		return endControl;
	}
	const neighbourControl = offsetFrom(neighbour, neighbourHandle);
	return liesOn(neighbourControl, end) ? neighbour : neighbourControl;
};

/**
 * The point each end of an open poly line heads toward as it leaves that end:
 * the direction from the end vertex to this point is the line's tangent there
 * (calcPolyEndAimPoints, which aims an arrowhead along a curved end over the
 * head's length, falls back on it). On the end segment that
 * is its control point on the end's side, or, where that one lies on the end
 * vertex (a zero or missing handle), the other control point, or, where that one
 * does too, the vertex at the segment's other end: the order the cubic's own
 * derivative falls back in, so a straight end segment gives its other vertex.
 *
 * @param vertices - The line's vertices in drawing order, in world coordinates;
 *   only the first two and the last two are read
 * @returns `start` for the first vertex (read off the first segment) and `end`
 *   for the last (read off the last segment). A control point is a fresh point;
 *   the other vertex is returned as the element of `vertices` itself (handles and
 *   all), to be read, not written. When every candidate lies on the end vertex
 *   the segment has no direction, and the other vertex is returned all the same
 * @throws RangeError for fewer than two vertices, which hold no segment
 */
export const calcPolyEndTangentPoints = (
	vertices: readonly PolyVertex[],
): { start: Point; end: Point } => {
	const count = vertices.length;
	if (count < 2) {
		throw new RangeError(
			`calcPolyEndTangentPoints needs at least two vertices, got ${count}`,
		);
	}
	const first = vertices[0];
	const second = vertices[1];
	const last = vertices[count - 1];
	const secondToLast = vertices[count - 2];
	// A straight end segment, the common case drawn on every render, answers its
	// neighbour as it is, with nothing built.
	return {
		start: isCurvedPolySegment(first, second)
			? calcCurvedEndTangentPoint(
					first,
					first.handleOut,
					second,
					second.handleIn,
				)
			: second,
		end: isCurvedPolySegment(secondToLast, last)
			? calcCurvedEndTangentPoint(
					last,
					last.handleIn,
					secondToLast,
					secondToLast.handleOut,
				)
			: secondToLast,
	};
};
