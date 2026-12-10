import {
	calcPolyEndTangentPoints,
	calcVectorAngleRad,
	type PolyVertex,
} from "@jiscribe/geometry";

import { dedupePoints } from "./dedupePoints";

/**
 * The path a line carrying arrowheads is drawn along and its heads are aimed
 * by: the line's points with each run closer than the drawing tells apart
 * collapsed (dedupePoints), so a point lying on an end does not leave that end
 * a zero-length segment to aim along. Each end's head faces along the line's
 * tangent there (calcArrowHeadRadians).
 *
 * @param points - The line's drawn points in world coordinates, in drawing order (a connector's resolved path, a polyline's points, handles and all)
 * @returns A fresh list of the points kept, handles included, each point dropped that lies within 0.5px of the last point kept and is joined to it by a straight segment; null when fewer than two remain (no points, or every point within 0.5px of the first), where no head can be aimed
 */
export const resolveArrowHeadPath = (
	points: readonly PolyVertex[],
): PolyVertex[] | null => {
	const arrowHeadPath = dedupePoints(points);
	return arrowHeadPath.length >= 2 ? arrowHeadPath : null;
};

/**
 * The angles the two arrowheads of a line are drawn at, each pointing out of
 * the line through its end, along the line's tangent there
 * (calcPolyEndTangentPoints): on a straight end segment that is the segment's
 * own direction, on a curved one the direction from its control point.
 *
 * @param path - A non-null return of resolveArrowHeadPath (two points or more, world coordinates); fewer than two throws
 * @returns Radians in [-π, π] (atan2), 0 pointing along +x and π/2 along +y (y down): `startRadians` faces from the start's tangent point through `path[0]` (`path[1]` on a straight first segment), `endRadians` from the end's through the last point (the second-to-last on a straight last segment)
 */
export const calcArrowHeadRadians = (
	path: readonly PolyVertex[],
): { startRadians: number; endRadians: number } => {
	const start = path[0];
	const end = path[path.length - 1];
	const tangentPoints = calcPolyEndTangentPoints(path);
	return {
		startRadians: calcVectorAngleRad(
			start.x,
			start.y,
			tangentPoints.start.x,
			tangentPoints.start.y,
		),
		endRadians: calcVectorAngleRad(
			end.x,
			end.y,
			tangentPoints.end.x,
			tangentPoints.end.y,
		),
	};
};
