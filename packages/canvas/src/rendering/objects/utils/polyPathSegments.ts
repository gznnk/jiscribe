import {
	calcPolySegmentBezier,
	isCurvedPolySegment,
	type CubicBezier,
	type PolyVertex,
} from "@jiscribe/geometry";

import { insetCubicBezierChainEnds } from "./insetCubicBezierChainEnds";
import { insetPolylineEnds } from "./insetPolylineEnds";

/** How many equal steps of `t` a curved end segment's length is measured over when it is shortened. */
const CURVED_END_LENGTH_STEPS = 32;

/**
 * One segment of a poly shape as it is drawn: the cubic it runs along
 * (calcPolySegmentBezier), and whether it is drawn as that curve or as a
 * straight line between the cubic's ends.
 */
export type PolyPathSegment = {
	curve: CubicBezier;
	/** False for a segment no handle bends (isCurvedPolySegment), drawn as a line. */
	curved: boolean;
};

/**
 * The segments of a poly shape in drawing order, the closing one last where
 * `closed`.
 *
 * @param vertices - The shape's vertices in drawing order; fewer than two give no segment
 * @param closed - Whether a segment also runs from the last vertex back to the first (a polygon)
 */
export const buildPolyPathSegments = (
	vertices: readonly PolyVertex[],
	closed: boolean,
): PolyPathSegment[] => {
	const count = vertices.length;
	if (count < 2) {
		return [];
	}
	const segmentCount = closed ? count : count - 1;
	const segments: PolyPathSegment[] = [];
	for (let index = 0; index < segmentCount; index++) {
		const from = vertices[index];
		const to = vertices[(index + 1) % count];
		segments.push({
			curve: calcPolySegmentBezier(from, to),
			curved: isCurvedPolySegment(from, to),
		});
	}
	return segments;
};

/** One end segment shortened at its start and end, by its own rule: along the curve, or along the line. */
const insetSegment = (
	segment: PolyPathSegment,
	startInset: number,
	endInset: number,
): PolyPathSegment => {
	if (segment.curved) {
		return {
			curve: insetCubicBezierChainEnds(
				[segment.curve],
				startInset,
				endInset,
				CURVED_END_LENGTH_STEPS,
			)[0],
			curved: true,
		};
	}
	const [start, end] = insetPolylineEnds(
		[segment.curve.p0, segment.curve.p3],
		startInset,
		endInset,
	);
	return {
		curve: { p0: start, control1: start, control2: end, p3: end },
		curved: false,
	};
};

/**
 * An open line's segments with its two ends shortened under its arrowheads,
 * the curve counterpart of insetPolylineEnds and following its rule: only the
 * first and the last segment are shortened, each by at most its own length,
 * and a single segment shortened at both ends has the two insets scaled down
 * together. A straight end moves along itself; a curved one is cut along the
 * curve (insetCubicBezierChainEnds), so it is still drawn on the original curve.
 *
 * @param segments - An open line's segments (buildPolyPathSegments with `closed` false)
 * @param startInset - Distance to take off the start, world units; 0 or less takes nothing
 * @param endInset - Distance to take off the end, likewise
 * @returns A new array; the segments between the ends are the same objects
 */
export const insetPolyPathSegmentEnds = (
	segments: readonly PolyPathSegment[],
	startInset: number,
	endInset: number,
): PolyPathSegment[] => {
	if (segments.length === 0) {
		return [];
	}
	if (segments.length === 1) {
		return [insetSegment(segments[0], startInset, endInset)];
	}
	const lastIndex = segments.length - 1;
	return [
		insetSegment(segments[0], startInset, 0),
		...segments.slice(1, lastIndex),
		insetSegment(segments[lastIndex], 0, endInset),
	];
};

/**
 * Formats a poly shape's segments as a `<path>` `d` string: a move to the first
 * segment's start, then `C` for a curved segment and `L` for a straight one,
 * each starting where the one before it ends. Where `closed`, the path ends in
 * `Z`, which draws a straight closing segment by itself.
 *
 * @param segments - The segments in drawing order (buildPolyPathSegments), in
 *   the element's own coordinates; none yields an empty string
 * @param closed - Whether the last segment is the closing one, back to the first vertex
 */
export const formatPolyPathSegments = (
	segments: readonly PolyPathSegment[],
	closed: boolean,
): string => {
	if (segments.length === 0) {
		return "";
	}
	const { p0 } = segments[0].curve;
	const commands = [`M ${p0.x},${p0.y}`];
	segments.forEach(({ curve, curved }, index) => {
		const { control1, control2, p3 } = curve;
		if (curved) {
			commands.push(
				`C ${control1.x},${control1.y} ${control2.x},${control2.y} ${p3.x},${p3.y}`,
			);
		} else if (!closed || index < segments.length - 1) {
			commands.push(`L ${p3.x},${p3.y}`);
		}
	});
	if (closed) {
		commands.push("Z");
	}
	return commands.join(" ");
};
