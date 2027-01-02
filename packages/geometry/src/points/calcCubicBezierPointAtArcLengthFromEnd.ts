import { calcCubicBezierArcLengths } from "./calcCubicBezierArcLengths";
import { calcCubicBezierTAtArcLengthFromEnd } from "./calcCubicBezierTAtArcLengthFromEnd";
import { sliceCubicBezier, type CubicBezier } from "./sliceCubicBezier";
import type { Point } from "../types/Point";

/**
 * The point `distance` back along a cubic Bézier curve from its end, the
 * counterpart of calcCubicBezierPointAtArcLength. The t is read from the start
 * of the same table (calcCubicBezierTAtArcLengthFromEnd), as a cut made this
 * far from the end is.
 *
 * @param curve - The curve, in any units
 * @param distance - How far back along the curve from `p3`, in the curve's
 *   units; the curve's measured length or more gives `p0`, and 0 or less (or
 *   `NaN`) gives `p3`
 * @param lengthSteps - How many equal steps of t the length is measured over;
 *   a caller cutting the same curve by length passes the count it cuts with,
 *   so the point and the cut land on the same t. 0 measures no length, so
 *   every distance above 0 gives `p0`
 * @returns A fresh point, never one of the curve's own
 */
export const calcCubicBezierPointAtArcLengthFromEnd = (
	curve: CubicBezier,
	distance: number,
	lengthSteps: number,
): Point => {
	if (!(distance > 0)) {
		return { x: curve.p3.x, y: curve.p3.y };
	}
	const { lengths, total } = calcCubicBezierArcLengths(curve, lengthSteps);
	if (distance >= total) {
		return { x: curve.p0.x, y: curve.p0.y };
	}
	const t = calcCubicBezierTAtArcLengthFromEnd(lengths, distance);
	return sliceCubicBezier(curve, t, t).p0;
};
