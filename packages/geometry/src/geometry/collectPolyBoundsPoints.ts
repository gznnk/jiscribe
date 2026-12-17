import { flattenPolyVertices } from "./flattenPolyVertices";
import { hasPolyCurve } from "./hasPolyCurve";
import { POLY_BOUNDS_TOLERANCE } from "../constants/POLY_BOUNDS_TOLERANCE";
import type { Point } from "../types/Point";
import type { PolyVertex } from "../types/PolyVertex";

/**
 * The points a poly shape's extent is measured from: its axis-aligned box
 * ({@link calcPolyBoundingBox}), and the extent along any other pair of axes
 * (a rotated group's frame, say). A shape with no curve ({@link hasPolyCurve})
 * gives its vertices; a curved one its outline flattened within
 * {@link POLY_BOUNDS_TOLERANCE} ({@link flattenPolyVertices}), so a curve
 * bulging past its vertices is inside the box, by at most that tolerance short
 * of its true extreme.
 *
 * @param vertices - The shape's vertices in drawing order, in world coordinates
 * @param closed - Whether a segment also runs from the last vertex back to the
 *   first (a polygon), whose bulge then counts too
 * @returns `vertices` itself, not a copy, when no segment is curved; fresh points
 *   otherwise. Empty for no vertices
 */
export const collectPolyBoundsPoints = (
	vertices: readonly PolyVertex[],
	closed: boolean,
): readonly Point[] =>
	hasPolyCurve(vertices, closed)
		? flattenPolyVertices(vertices, closed, POLY_BOUNDS_TOLERANCE)
		: vertices;
