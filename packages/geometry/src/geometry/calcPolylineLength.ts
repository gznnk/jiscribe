import type { Point } from "../types";

/**
 * Length of an open polyline: the sum of its segments' lengths.
 *
 * @param points - Vertices in order; fewer than two give 0, and repeated
 *   points add nothing
 * @returns The length in the points' own units
 */
export function calcPolylineLength(points: readonly Point[]): number {
	let length = 0;
	for (let i = 1; i < points.length; i++) {
		length += Math.hypot(
			points[i].x - points[i - 1].x,
			points[i].y - points[i - 1].y,
		);
	}
	return length;
}
