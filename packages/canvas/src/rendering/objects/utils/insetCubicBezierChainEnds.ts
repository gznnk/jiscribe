import {
	sampleCubicBezier,
	sliceCubicBezier,
	type CubicBezier,
	type Point,
} from "@jiscribe/geometry";

/** The curve's samples and the length travelled up to each, from its start. */
const measureCurve = (
	curve: CubicBezier,
	segments: number,
): { lengths: number[]; total: number } => {
	const samples: Point[] = sampleCubicBezier(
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

/** The `t` at which the curve has run `distance` along itself, interpolated between its samples. */
const calcTAtLength = (
	lengths: readonly number[],
	distance: number,
): number => {
	const segments = lengths.length - 1;
	for (let index = 1; index <= segments; index++) {
		if (lengths[index] >= distance) {
			const segmentLength = lengths[index] - lengths[index - 1];
			const within =
				segmentLength === 0
					? 0
					: (distance - lengths[index - 1]) / segmentLength;
			return (index - 1 + within) / segments;
		}
	}
	return 1;
};

/** Drops `distance` off the start of the chain, along the curves. */
const trimChainStart = (
	curves: readonly CubicBezier[],
	distance: number,
	segments: number,
): CubicBezier[] => {
	let remaining = distance;
	for (let index = 0; index < curves.length; index++) {
		const { lengths, total } = measureCurve(curves[index], segments);
		// The last curve is cut rather than dropped, so cuts that meet leave a point.
		if (remaining >= total && index < curves.length - 1) {
			remaining -= total;
			continue;
		}
		return [
			sliceCubicBezier(curves[index], calcTAtLength(lengths, remaining), 1),
			...curves.slice(index + 1),
		];
	}
	return [];
};

/** Drops `distance` off the end of the chain, along the curves. */
const trimChainEnd = (
	curves: readonly CubicBezier[],
	distance: number,
	segments: number,
): CubicBezier[] => {
	let remaining = distance;
	for (let index = curves.length - 1; index >= 0; index--) {
		const { lengths, total } = measureCurve(curves[index], segments);
		if (remaining >= total && index > 0) {
			remaining -= total;
			continue;
		}
		return [
			...curves.slice(0, index),
			sliceCubicBezier(
				curves[index],
				0,
				calcTAtLength(lengths, Math.max(total - remaining, 0)),
			),
		];
	}
	return [];
};

/**
 * Shortens a chain of cubic Béziers at both ends by a distance measured along the curves, the
 * curve counterpart of insetPolylineEnds: the line then stops where an arrowhead's base is, while
 * the head is still drawn at the original end. An end curve shorter than what is left to take off
 * is dropped whole and the rest taken off the next; the curve where the cut falls is split there
 * (sliceCubicBezier), so what remains is drawn exactly on the original curve.
 *
 * As in insetPolylineEnds, the two insets are scaled down together when they add up to more than
 * the chain's length, so the two cuts meet rather than cross.
 *
 * @param curves - The chain in drawing order, each curve starting where the previous one ends
 * @param startInset - Distance to take off the start, in the curves' units; 0 or less takes nothing
 * @param endInset - Distance to take off the end, likewise
 * @param segmentsPerCurve - How many equal steps of `t` each curve's length is measured over
 * @returns The remaining curves, a new array; the input itself is not touched. Never empty for a
 *   non-empty chain: where the two cuts meet, a curve collapsed to that point
 */
export const insetCubicBezierChainEnds = (
	curves: readonly CubicBezier[],
	startInset: number,
	endInset: number,
	segmentsPerCurve: number,
): CubicBezier[] => {
	let clampedStart = Math.max(startInset, 0);
	let clampedEnd = Math.max(endInset, 0);
	if (curves.length === 0 || (clampedStart <= 0 && clampedEnd <= 0)) {
		return [...curves];
	}
	const totalLength = curves.reduce(
		(sum, curve) => sum + measureCurve(curve, segmentsPerCurve).total,
		0,
	);
	const totalInset = clampedStart + clampedEnd;
	if (totalInset > totalLength) {
		clampedStart = (clampedStart / totalInset) * totalLength;
		clampedEnd = (clampedEnd / totalInset) * totalLength;
	}
	const startTrimmed =
		clampedStart > 0
			? trimChainStart(curves, clampedStart, segmentsPerCurve)
			: [...curves];
	return clampedEnd > 0
		? trimChainEnd(startTrimmed, clampedEnd, segmentsPerCurve)
		: startTrimmed;
};
