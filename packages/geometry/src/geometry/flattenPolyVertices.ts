import { flattenPolySegment } from "./flattenPolySegment";
import type { Point } from "../types/Point";
import type { PolyVertex } from "../types/PolyVertex";

/**
 * A poly shape's outline as plain points: each segment replaced by
 * {@link flattenPolySegment}'s run, so a straight segment contributes its ends
 * alone and a curve the points along it. What a reader that knows only straight
 * segments (a distance to a polyline, a point-in-polygon test, a bounding box)
 * can take in place of the vertices.
 *
 * @param vertices - The shape's vertices in drawing order, in world coordinates
 * @param closed - Whether a segment also runs from the last vertex back to the
 *   first (a polygon). Its points come last, and the first vertex is not
 *   repeated after them, matching how a polygon's vertices are listed
 * @param tolerance - Largest distance a chord may stray from a curve, in world
 *   units (see {@link flattenPolySegment})
 * @returns Fresh points carrying only `x` / `y`, every vertex among them in
 *   order. Empty for no vertices; the vertex alone for one
 */
export const flattenPolyVertices = (
	vertices: readonly PolyVertex[],
	closed: boolean,
	tolerance: number,
): Point[] => {
	const count = vertices.length;
	if (count < 2) {
		return vertices.map(({ x, y }) => ({ x, y }));
	}
	const flattened: Point[] = [{ x: vertices[0].x, y: vertices[0].y }];
	for (let index = 0; index < count - 1; index++) {
		flattened.push(
			...flattenPolySegment(
				vertices[index],
				vertices[index + 1],
				tolerance,
			).slice(1),
		);
	}
	if (closed) {
		// The closing run's last point is the first vertex, already listed.
		flattened.push(
			...flattenPolySegment(vertices[count - 1], vertices[0], tolerance).slice(
				1,
				-1,
			),
		);
	}
	return flattened;
};
