/**
 * The t at which a cubic Bézier curve has run `distance` along itself, from its
 * start: found in the table calcCubicBezierArcLengths built, and interpolated
 * linearly between the two samples the distance falls between. Evaluate the
 * curve at the t this returns (sliceCubicBezier) for the point on the curve
 * itself rather than on the chord between those samples.
 *
 * @param lengths - The running totals `lengths` of calcCubicBezierArcLengths,
 *   starting at 0; the steps of t are read from how many there are
 * @param distance - How far along the curve from its start, in the curve's
 *   units; 0 or less gives 0, and the curve's whole length or more (or `NaN`)
 *   gives 1
 * @returns t ∈ [0, 1] on the curve the table was measured from
 */
export const calcCubicBezierTAtArcLength = (
	lengths: readonly number[],
	distance: number,
): number => {
	if (distance <= 0) {
		return 0;
	}
	const segments = lengths.length - 1;
	for (let index = 1; index <= segments; index++) {
		// Running totals never fall, so the first one reaching `distance` follows
		// one below it, and the step between them is not empty.
		if (lengths[index] >= distance) {
			const within =
				(distance - lengths[index - 1]) / (lengths[index] - lengths[index - 1]);
			return (index - 1 + within) / segments;
		}
	}
	return 1;
};
