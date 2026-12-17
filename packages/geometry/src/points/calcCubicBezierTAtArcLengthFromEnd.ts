import { calcCubicBezierTAtArcLength } from "./calcCubicBezierTAtArcLength";

/**
 * The t at which a cubic Bézier curve is still `distance` along itself short of
 * its end: calcCubicBezierTAtArcLength at the curve's whole length less
 * `distance`, read from the start in the same table rather than measured again
 * from the end, so a cut and a point taken this far from the end land on the
 * same t.
 *
 * @param lengths - The running totals `lengths` of calcCubicBezierArcLengths,
 *   starting at 0; the last is taken as the curve's whole length
 * @param distance - How far back along the curve from its end, in the curve's
 *   units; the curve's whole length or more gives 0, and 0 or less the t the
 *   whole length is first reached at (1, unless the last steps of t run no
 *   length: then the first of them; 0 for a curve of no length). `NaN` gives 1
 * @returns t ∈ [0, 1] on the curve the table was measured from
 */
export const calcCubicBezierTAtArcLengthFromEnd = (
	lengths: readonly number[],
	distance: number,
): number =>
	calcCubicBezierTAtArcLength(
		lengths,
		Math.max(lengths[lengths.length - 1] - Math.max(distance, 0), 0),
	);
