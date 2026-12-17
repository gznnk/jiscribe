import type { Point } from "../types/Point";

/** A cubic Bézier curve given by its four control points. */
export type CubicBezier = {
	/** Start point of the curve. */
	p0: Point;
	/** First control point, pulling the curve away from `p0`. */
	control1: Point;
	/** Second control point, pulling the curve away from `p3`. */
	control2: Point;
	/** End point of the curve. */
	p3: Point;
};

const lerpPoint = (from: Point, to: Point, t: number): Point => ({
	x: from.x + (to.x - from.x) * t,
	y: from.y + (to.y - from.y) * t,
});

/**
 * The curve's blossom: de Casteljau with a different t at each of the three
 * levels. Symmetric in its three parameters, and equal to the curve's point
 * when all three are the same t.
 */
const calcCubicBezierBlossom = (
	curve: CubicBezier,
	u: number,
	v: number,
	w: number,
): Point => {
	const a = lerpPoint(curve.p0, curve.control1, u);
	const b = lerpPoint(curve.control1, curve.control2, u);
	const c = lerpPoint(curve.control2, curve.p3, u);
	return lerpPoint(lerpPoint(a, b, v), lerpPoint(b, c, v), w);
};

/**
 * Extracts the part of a cubic Bézier curve over t ∈ [tStart, tEnd] as a cubic
 * Bézier of its own (de Casteljau subdivision at both ends), so a partial curve
 * can be drawn exactly instead of being approximated by sampled points
 * (`sampleCubicBezier`).
 *
 * @param curve - The full curve
 * @param tStart - Start of the extracted range, as t on the full curve; values
 *   outside [0, 1] extrapolate along the same cubic
 * @param tEnd - End of the extracted range, as t on the full curve; equal to
 *   `tStart` collapses every control point onto that one point
 * @returns The extracted curve's own control points; `p0` / `p3` are the full
 *   curve evaluated at tStart / tEnd
 */
export function sliceCubicBezier(
	curve: CubicBezier,
	tStart: number,
	tEnd: number,
): CubicBezier {
	return {
		p0: calcCubicBezierBlossom(curve, tStart, tStart, tStart),
		control1: calcCubicBezierBlossom(curve, tStart, tStart, tEnd),
		control2: calcCubicBezierBlossom(curve, tStart, tEnd, tEnd),
		p3: calcCubicBezierBlossom(curve, tEnd, tEnd, tEnd),
	};
}
