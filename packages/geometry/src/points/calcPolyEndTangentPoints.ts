import type { Point } from "../types/Point";
import type { PolyVertex } from "../types/PolyVertex";

/** `vertex` moved by `offset`; the vertex itself where the handle is left out. */
const offsetFrom = (vertex: Point, offset: Point | undefined): Point => ({
	x: vertex.x + (offset?.x ?? 0),
	y: vertex.y + (offset?.y ?? 0),
});

/** The first of `candidates` not lying on `end`, or the last one when all do. */
const pickTangentPoint = (end: Point, candidates: readonly Point[]): Point =>
	candidates.find(
		(candidate) => candidate.x !== end.x || candidate.y !== end.y,
	) ?? candidates[candidates.length - 1];

/**
 * The point each end of an open poly line heads toward as it leaves that end:
 * the direction from the end vertex to this point is the line's tangent there,
 * which is where an arrowhead at that end is aimed from. On the end segment that
 * is its control point on the end's side, or, where that one lies on the end
 * vertex (a zero or missing handle), the other control point, or, where that one
 * does too, the vertex at the segment's other end: the order the cubic's own
 * derivative falls back in, so a straight end segment gives its other vertex.
 *
 * @param vertices - The line's vertices in drawing order, in world coordinates;
 *   only the first two and the last two are read
 * @returns `start` for the first vertex (read off the first segment) and `end`
 *   for the last (read off the last segment), fresh points. When every candidate
 *   lies on the end vertex the segment has no direction, and the other vertex
 *   is returned all the same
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
	return {
		start: pickTangentPoint(first, [
			offsetFrom(first, first.handleOut),
			offsetFrom(second, second.handleIn),
			{ x: second.x, y: second.y },
		]),
		end: pickTangentPoint(last, [
			offsetFrom(last, last.handleIn),
			offsetFrom(secondToLast, secondToLast.handleOut),
			{ x: secondToLast.x, y: secondToLast.y },
		]),
	};
};
