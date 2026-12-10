import { flattenPolySegment } from "./flattenPolySegment";
import { isCurvedPolySegment } from "./isCurvedPolySegment";
import type { PolyVertex } from "../types/PolyVertex";

/** `vertex` copied with the handles named dropped and the rest kept as they are. */
const copyVertex = (
	vertex: PolyVertex,
	dropHandleIn: boolean,
	dropHandleOut: boolean,
): PolyVertex => {
	const copied: PolyVertex = { x: vertex.x, y: vertex.y };
	if (!dropHandleIn && vertex.handleIn !== undefined) {
		copied.handleIn = { x: vertex.handleIn.x, y: vertex.handleIn.y };
	}
	if (!dropHandleOut && vertex.handleOut !== undefined) {
		copied.handleOut = { x: vertex.handleOut.x, y: vertex.handleOut.y };
	}
	return copied;
};

/**
 * An open poly line with its first and last segments, where curved, replaced by
 * the straight runs {@link flattenPolySegment} gives, and every other segment
 * left as it was. What shortening a line's ends under its arrowheads works on:
 * the ends become runs of straight pieces a distance can be taken off along,
 * while the curves in between keep their handles and can still be drawn exactly.
 *
 * @param vertices - The line's vertices in drawing order, in world coordinates;
 *   read as open, so no segment runs from the last back to the first
 * @param tolerance - Largest distance a chord may stray from a curve, in world
 *   units (see {@link flattenPolySegment})
 * @returns Fresh vertices: each flattened segment's points between its two
 *   vertices, and those two vertices without the handle on the flattened side
 *   (the handles left on them bend only segments kept as they were). A line with
 *   no curved end segment comes back as copies of `vertices`; fewer than two
 *   vertices come back copied as they are
 */
export const flattenPolyEndSegments = (
	vertices: readonly PolyVertex[],
	tolerance: number,
): PolyVertex[] => {
	const count = vertices.length;
	if (count < 2) {
		return vertices.map((vertex) => copyVertex(vertex, false, false));
	}
	const lastSegmentIndex = count - 2;
	const isFlattened = (segmentIndex: number): boolean =>
		(segmentIndex === 0 || segmentIndex === lastSegmentIndex) &&
		isCurvedPolySegment(vertices[segmentIndex], vertices[segmentIndex + 1]);

	const result: PolyVertex[] = [];
	for (let index = 0; index < count; index++) {
		const vertex = vertices[index];
		result.push(
			copyVertex(
				vertex,
				index > 0 && isFlattened(index - 1),
				index < count - 1 && isFlattened(index),
			),
		);
		if (index < count - 1 && isFlattened(index)) {
			result.push(
				...flattenPolySegment(vertex, vertices[index + 1], tolerance).slice(
					1,
					-1,
				),
			);
		}
	}
	return result;
};
