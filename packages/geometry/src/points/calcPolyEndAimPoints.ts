import { calcCubicBezierArcLengths } from "./calcCubicBezierArcLengths";
import { calcCubicBezierTAtArcLength } from "./calcCubicBezierTAtArcLength";
import { calcCubicBezierTAtArcLengthFromEnd } from "./calcCubicBezierTAtArcLengthFromEnd";
import { calcPolyEndTangentPoints } from "./calcPolyEndTangentPoints";
import { sliceCubicBezier, type CubicBezier } from "./sliceCubicBezier";
import { POLY_CURVED_END_LENGTH_STEPS } from "../constants/POLY_CURVED_END_LENGTH_STEPS";
import { calcPolySegmentBezier } from "../geometry/calcPolySegmentBezier";
import { isCurvedPolySegment } from "../geometry/isCurvedPolySegment";
import type { Point } from "../types/Point";
import type { PolyVertex } from "../types/PolyVertex";

/**
 * The point `distance` along `curve` from one of its ends: from `p0` where
 * `fromEnd` is false, from `p3` where it is true, the other end where the curve
 * is no longer than that. The end side's t is read from the start
 * (calcCubicBezierTAtArcLengthFromEnd), as a cut made this far from the end is.
 */
const calcPointAlongCurveFromEnd = (
	curve: CubicBezier,
	distance: number,
	fromEnd: boolean,
): Point => {
	const { lengths, total } = calcCubicBezierArcLengths(
		curve,
		POLY_CURVED_END_LENGTH_STEPS,
	);
	if (distance >= total) {
		const otherEnd = fromEnd ? curve.p0 : curve.p3;
		return { x: otherEnd.x, y: otherEnd.y };
	}
	const t = fromEnd
		? calcCubicBezierTAtArcLengthFromEnd(lengths, distance)
		: calcCubicBezierTAtArcLength(lengths, distance);
	return sliceCubicBezier(curve, t, t).p0;
};

/** Whether `point` lies on `end`, coordinate for coordinate. */
const liesOn = (point: Point, end: Point): boolean =>
	point.x === end.x && point.y === end.y;

/**
 * The point each end of an open poly line aims an arrowhead from, the head
 * pointing from this point through the end vertex. On a curved end segment it
 * is the point `distance` back along that segment's curve from the end, so a
 * head that long runs from its base to its tip along the line it sits on
 * rather than along the tangent at the tip alone; the distance is taken on the
 * end segment only, the segment's other vertex answering for a distance as long
 * as the segment or longer. A straight end segment, a distance of 0 or less
 * (or `NaN`), or a point found lying on the end vertex itself (a curve that
 * comes back to where it left) answer the tangent point
 * (calcPolyEndTangentPoints) instead.
 *
 * The length is measured over POLY_CURVED_END_LENGTH_STEPS equal steps of t
 * (calcCubicBezierArcLengths), the found t evaluated on the curve itself.
 *
 * @param vertices - The line's vertices in drawing order, in world coordinates;
 *   only the first two and the last two are read
 * @param startDistance - How far back along the first segment from the first
 *   vertex, in world units: typically the length of the head drawn there
 * @param endDistance - How far back along the last segment from the last
 *   vertex, likewise; independent of `startDistance`, even on a single segment
 *   the two distances together outrun
 * @returns `start` for the first vertex and `end` for the last. A point found on
 *   a curve, or a curve's other vertex, is a fresh point; a tangent point is
 *   what calcPolyEndTangentPoints returns for that end
 * @throws RangeError for fewer than two vertices, which hold no segment
 */
export const calcPolyEndAimPoints = (
	vertices: readonly PolyVertex[],
	startDistance: number,
	endDistance: number,
): { start: Point; end: Point } => {
	const count = vertices.length;
	if (count < 2) {
		throw new RangeError(
			`calcPolyEndAimPoints needs at least two vertices, got ${count}`,
		);
	}
	const tangentPoints = calcPolyEndTangentPoints(vertices);
	const first = vertices[0];
	const second = vertices[1];
	const last = vertices[count - 1];
	const secondToLast = vertices[count - 2];
	let start = tangentPoints.start;
	if (startDistance > 0 && isCurvedPolySegment(first, second)) {
		const aimPoint = calcPointAlongCurveFromEnd(
			calcPolySegmentBezier(first, second),
			startDistance,
			false,
		);
		if (!liesOn(aimPoint, first)) {
			start = aimPoint;
		}
	}
	let end = tangentPoints.end;
	if (endDistance > 0 && isCurvedPolySegment(secondToLast, last)) {
		const aimPoint = calcPointAlongCurveFromEnd(
			calcPolySegmentBezier(secondToLast, last),
			endDistance,
			true,
		);
		if (!liesOn(aimPoint, last)) {
			end = aimPoint;
		}
	}
	return { start, end };
};
