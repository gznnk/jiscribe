import { isCurvedPolySegment } from "@jiscribe/geometry";
import type { Point, PolyVertex } from "@jiscribe/geometry";

/** One insert handle: where it is drawn, and the segment it inserts into. */
export type VertexInsertHandle = {
	point: Point;
	/** Index of the segment's first vertex; the closing segment's is the last vertex's. */
	segmentIndex: number;
};

/**
 * The insert handles of a line or shape: at `insertHandlePoints` where given
 * (one per segment, a curved connector's spans), and otherwise at the midpoint
 * of each straight segment. A curved segment (isCurvedPolySegment) gets no
 * handle, and the handles after it keep their own segment's index.
 *
 * @param points - The vertices in drawing order, handles and all
 * @param closed - Whether a segment also runs from the last vertex back to the
 *   first (a polygon); it gets a midpoint handle of its own, also where
 *   `insertHandlePoints` is given
 * @param insertHandlePoints - Where each open segment's handle goes, in order;
 *   omitted = the midpoints
 */
export const calcVertexInsertHandles = (
	points: readonly PolyVertex[],
	closed: boolean,
	insertHandlePoints?: readonly Point[],
): VertexInsertHandle[] => {
	const handles: VertexInsertHandle[] =
		insertHandlePoints?.map((point, segmentIndex) => ({
			point,
			segmentIndex,
		})) ?? [];
	const pushMidpoint = (
		segmentIndex: number,
		start: PolyVertex,
		end: PolyVertex,
	) => {
		if (isCurvedPolySegment(start, end)) {
			return;
		}
		handles.push({
			point: { x: (start.x + end.x) / 2, y: (start.y + end.y) / 2 },
			segmentIndex,
		});
	};
	for (let i = 0; !insertHandlePoints && i < points.length - 1; i++) {
		pushMidpoint(i, points[i], points[i + 1]);
	}
	if (closed && points.length >= 2) {
		pushMidpoint(points.length - 1, points[points.length - 1], points[0]);
	}
	return handles;
};
