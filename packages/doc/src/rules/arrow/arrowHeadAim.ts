import {
	calcPolyEndAimPoints,
	calcPolyEndTangentPoints,
	calcVectorAngleRad,
	type PolyVertex,
} from "@jiscribe/geometry";

import { dedupePoints } from "./dedupePoints";

/**
 * The path a line carrying arrowheads is drawn along and its heads are aimed
 * by: the line's points with each run closer than the drawing tells apart
 * collapsed (dedupePoints), so a point lying on an end does not leave that end
 * a zero-length segment to aim along. Each end's head faces out of the line
 * through that end (calcArrowHeadRadians).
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
 * the line through its end. A straight end segment aims a head along its own
 * direction. A curved one aims it along the line's tangent at the end
 * (calcPolyEndTangentPoints), or, where `headLengths` is given, from the point
 * that head's length back along the curve to the end (calcPolyEndAimPoints), so
 * the head runs along the curve it covers instead of off it.
 *
 * @param path - A non-null return of resolveArrowHeadPath (two points or more, world coordinates); fewer than two throws
 * @param headLengths - How far back from each end its head is drawn, in world units (calcArrowHeadLength); read on a curved end segment only, where 0 or less aims that end along the tangent and a length past the segment's own aims it from the segment's other vertex. Left out, both curved ends aim along the tangent
 * @returns Radians in [-π, π] (atan2), 0 pointing along +x and π/2 along +y (y down): `startRadians` faces from the start's aim point through `path[0]` (`path[1]` on a straight first segment), `endRadians` from the end's through the last point (the second-to-last on a straight last segment)
 */
export const calcArrowHeadRadians = (
	path: readonly PolyVertex[],
	headLengths?: { start: number; end: number },
): { startRadians: number; endRadians: number } => {
	const start = path[0];
	const end = path[path.length - 1];
	const aimPoints =
		headLengths === undefined
			? calcPolyEndTangentPoints(path)
			: calcPolyEndAimPoints(path, headLengths.start, headLengths.end);
	return {
		startRadians: calcVectorAngleRad(
			start.x,
			start.y,
			aimPoints.start.x,
			aimPoints.start.y,
		),
		endRadians: calcVectorAngleRad(
			end.x,
			end.y,
			aimPoints.end.x,
			aimPoints.end.y,
		),
	};
};
