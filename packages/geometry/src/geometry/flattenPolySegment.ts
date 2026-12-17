import { calcPolySegmentBezier } from "./calcPolySegmentBezier";
import { isCurvedPolySegment } from "./isCurvedPolySegment";
import { sampleCubicBezier } from "../points/sampleCubicBezier";
import type { CubicBezier } from "../points/sliceCubicBezier";
import type { Point } from "../types/Point";
import type { PolyVertex } from "../types/PolyVertex";

/** Most chords one curved segment is split into, whatever the tolerance asks for. */
const MAX_FLATTEN_STEPS = 64;

/**
 * How many equal steps of t keep every chord within `tolerance` of the curve:
 * the chord error over a step h is at most h² / 8 · max|B''|, and max|B''| is at
 * most 6 times the larger second difference of the control points (Wang's bound).
 */
const calcFlattenSteps = (curve: CubicBezier, tolerance: number): number => {
	const { p0, control1, control2, p3 } = curve;
	const secondDifference = Math.max(
		Math.hypot(
			p0.x - 2 * control1.x + control2.x,
			p0.y - 2 * control1.y + control2.y,
		),
		Math.hypot(
			control1.x - 2 * control2.x + p3.x,
			control1.y - 2 * control2.y + p3.y,
		),
	);
	const steps = Math.ceil(Math.sqrt((3 * secondDifference) / (4 * tolerance)));
	// A tolerance of 0, below 0 or NaN, or coordinates that are not finite, give
	// no usable count; they get the most steps there are.
	if (!Number.isFinite(steps)) {
		return MAX_FLATTEN_STEPS;
	}
	return Math.min(Math.max(steps, 1), MAX_FLATTEN_STEPS);
};

/**
 * One segment of a poly shape as a run of points along it: its two ends alone
 * when it is straight ({@link isCurvedPolySegment}), and otherwise points on the
 * curve at equal steps of t, few enough to stay cheap and many enough that no
 * chord between two of them strays more than `tolerance` from the curve (at most
 * 64 chords, past which the tolerance is no longer met).
 *
 * @param from - The vertex the segment leaves
 * @param to - The vertex the segment arrives at
 * @param tolerance - Largest distance a chord may stray from the curve, in world
 *   units; 0, a negative value or NaN takes the 64 chords
 * @returns Fresh points carrying only `x` / `y`, starting at `from` and ending at
 *   `to`, both included
 */
export const flattenPolySegment = (
	from: PolyVertex,
	to: PolyVertex,
	tolerance: number,
): Point[] => {
	if (!isCurvedPolySegment(from, to)) {
		return [
			{ x: from.x, y: from.y },
			{ x: to.x, y: to.y },
		];
	}
	const curve = calcPolySegmentBezier(from, to);
	const samples = sampleCubicBezier(
		curve.p0,
		curve.control1,
		curve.control2,
		curve.p3,
		calcFlattenSteps(curve, tolerance),
	);
	// The ends are the vertices themselves rather than the curve evaluated at 0
	// and 1, which float arithmetic may leave a hair off them.
	samples[0] = { x: from.x, y: from.y };
	samples[samples.length - 1] = { x: to.x, y: to.y };
	return samples;
};
