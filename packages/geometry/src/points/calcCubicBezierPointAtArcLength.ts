import { calcCubicBezierArcLengths } from "./calcCubicBezierArcLengths";
import { calcCubicBezierTAtArcLength } from "./calcCubicBezierTAtArcLength";
import { sliceCubicBezier, type CubicBezier } from "./sliceCubicBezier";
import type { Point } from "../types/Point";

/**
 * The point `distance` along a cubic Bézier curve from its start. The length is
 * measured over `lengthSteps` equal steps of t (calcCubicBezierArcLengths) and
 * the t found there evaluated on the curve itself, so the point lies on the
 * curve however coarse the measure.
 *
 * @param curve - The curve, in any units
 * @param distance - How far along the curve from `p0`, in the curve's units;
 *   0 or less (or `NaN`) gives `p0`, the curve's measured length or more `p3`
 * @param lengthSteps - How many equal steps of t the length is measured over;
 *   a caller cutting the same curve by length passes the count it cuts with,
 *   so the point and the cut land on the same t. 0 measures no length, so
 *   every distance above 0 gives `p3`
 * @returns A fresh point, never one of the curve's own
 */
export const calcCubicBezierPointAtArcLength = (
	curve: CubicBezier,
	distance: number,
	lengthSteps: number,
): Point => {
	if (!(distance > 0)) {
		return { x: curve.p0.x, y: curve.p0.y };
	}
	const { lengths, total } = calcCubicBezierArcLengths(curve, lengthSteps);
	if (distance >= total) {
		return { x: curve.p3.x, y: curve.p3.y };
	}
	const t = calcCubicBezierTAtArcLength(lengths, distance);
	return sliceCubicBezier(curve, t, t).p0;
};
