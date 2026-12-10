import {
	isCurvedPolySegment,
	mapPolyVertex,
	type PolyVertex,
} from "@jiscribe/geometry";

/** Consecutive points closer than this distance (px) are treated as identical and collapsed. */
const COINCIDENT_EPSILON = 0.5;

/** `vertex` copied: its coordinates, and the handles it holds as fresh offsets. */
const copyVertex = (vertex: PolyVertex): PolyVertex =>
	mapPolyVertex(
		vertex,
		(point) => point,
		(offset) => offset,
	);

/**
 * Returns a new point list with consecutive nearly-identical points collapsed.
 *
 * In polyline connectors, stale waypoints (such as endpoint coordinates written by
 * an older version) can overlap an endpoint. Drawing them as-is produces zero-length
 * segments and degenerates the arrow angle at the end. Points within `COINCIDENT_EPSILON`
 * of the previous point are dropped, restoring the effective polyline (a straight line
 * in the overlapping case).
 *
 * Because only the immediately preceding point is compared, a point that moves away and
 * later returns to the same coordinate is not collapsed and remains.
 *
 * A point reached by a curved segment (isCurvedPolySegment) is kept however close it
 * is, the curve between the two being drawn all the same. A point dropped hands its
 * `handleOut` on to the point kept before it, the segment it led off now leaving from
 * there.
 *
 * @param points - The drawn path in world coordinates, in drawing order; an empty list
 *   answers an empty list. Its points may carry handles (a curved polyline's vertices)
 * @returns The points kept, each a fresh object carrying the handles it held; the first
 *   of every run within 0.5px of its predecessor and joined to it by straight segments
 *   survives
 */
export const dedupePoints = (points: readonly PolyVertex[]): PolyVertex[] => {
	const result: PolyVertex[] = [];
	for (const p of points) {
		const last = result[result.length - 1];
		if (
			!last ||
			isCurvedPolySegment(last, p) ||
			Math.hypot(p.x - last.x, p.y - last.y) > COINCIDENT_EPSILON
		) {
			result.push(copyVertex(p));
		} else if (p.handleOut !== undefined) {
			// The segment from `last` to `p` was straight, so `last` held no
			// handleOut that bent anything.
			last.handleOut = { x: p.handleOut.x, y: p.handleOut.y };
		}
	}
	return result;
};
