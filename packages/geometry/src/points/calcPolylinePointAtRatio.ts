import { calcEuclideanDistance } from "./calcEuclideanDistance";
import type { Point } from "../types/Point";

/**
 * The point a share of the way along an open polyline, measured by length, or a point
 * set off to the side of the line there.
 *
 * @param points - Vertices in order; repeated ones add nothing to the length
 * @param ratio - Share of the whole length from the first vertex, brought into 0..1:
 *   below 0 gives the first vertex, above 1 the last
 * @param offset - Signed distance off the line in the points' own units, at right
 *   angles to the segment the point falls on (the earlier of the two at a vertex):
 *   positive toward (-dy, dx) of the direction it runs in, its right-hand side where y
 *   grows downward. Defaults to 0; a segment of no length has no sides, so none is
 *   applied there
 * @returns A fresh point: a copy of the only vertex where there is one alone, null for
 *   none
 */
export const calcPolylinePointAtRatio = (
	points: readonly Point[],
	ratio: number,
	offset = 0,
): Point | null => {
	if (points.length < 2) {
		return points.length === 1 ? { ...points[0] } : null;
	}

	const segmentLengths: number[] = [];
	let totalLength = 0;
	for (let i = 0; i < points.length - 1; i++) {
		const length = calcEuclideanDistance(
			points[i].x,
			points[i].y,
			points[i + 1].x,
			points[i + 1].y,
		);
		segmentLengths.push(length);
		totalLength += length;
	}
	if (totalLength === 0) {
		return { ...points[0] };
	}

	let remaining = Math.min(1, Math.max(0, ratio)) * totalLength;
	let segmentIndex = 0;
	while (
		segmentIndex < segmentLengths.length - 1 &&
		remaining > segmentLengths[segmentIndex]
	) {
		remaining -= segmentLengths[segmentIndex];
		segmentIndex += 1;
	}

	const start = points[segmentIndex];
	const end = points[segmentIndex + 1];
	const segmentLength = segmentLengths[segmentIndex];
	const segmentRatio = segmentLength === 0 ? 0 : remaining / segmentLength;
	const x = start.x + (end.x - start.x) * segmentRatio;
	const y = start.y + (end.y - start.y) * segmentRatio;
	if (offset === 0 || segmentLength === 0) {
		return { x, y };
	}

	const directionX = (end.x - start.x) / segmentLength;
	const directionY = (end.y - start.y) / segmentLength;
	return { x: x - directionY * offset, y: y + directionX * offset };
};
