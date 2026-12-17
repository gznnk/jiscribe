import { sampleCubicBezier } from "./sampleCubicBezier";
import type { CubicBezier } from "./sliceCubicBezier";

/**
 * Measures a cubic Bézier curve's length along itself: the curve is sampled at
 * equal steps of t (sampleCubicBezier) and the chords between the samples are
 * summed. The table this builds is what calcCubicBezierTAtArcLength reads a t
 * from, so one sampling answers both the length and any number of t's.
 *
 * @param curve - The curve to measure, in any coordinate space: `lengths` and
 *   `total` come out in the units of its coordinates, a straight curve from
 *   (0,0) to (100,0) measuring 100
 * @param segments - How many equal steps of t ∈ [0, 1] the curve is measured
 *   over; a positive integer, more steps reading the length closer to the
 *   curve's own (chords never exceed it). 0 or less measures nothing: `lengths`
 *   is `[0]` and `total` 0
 * @returns `lengths`, `segments + 1` running totals from the start (`lengths[i]`
 *   is the length up to t = i / segments, starting at 0), and `total`, the last
 *   of them: the whole curve's length
 */
export const calcCubicBezierArcLengths = (
	curve: CubicBezier,
	segments: number,
): { lengths: number[]; total: number } => {
	const samples = sampleCubicBezier(
		curve.p0,
		curve.control1,
		curve.control2,
		curve.p3,
		segments,
	);
	const lengths = [0];
	for (let index = 1; index < samples.length; index++) {
		lengths.push(
			lengths[index - 1] +
				Math.hypot(
					samples[index].x - samples[index - 1].x,
					samples[index].y - samples[index - 1].y,
				),
		);
	}
	return { lengths, total: lengths[lengths.length - 1] };
};
