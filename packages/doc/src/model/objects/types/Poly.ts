import { isArray, isObject } from "@jiscribe/basic-validators";
import { isPolyVertex, type Point, type PolyVertex } from "@jiscribe/geometry";

import { exhaustiveKeysOf } from "../utils/exhaustiveKeys";

/**
 * The poly geometry, the shape itself held as `points` (polygon / polyline):
 * its vertices may carry the handles that bend a segment into a cubic Bézier
 * (PolyVertex). A connector's waypoints are the route geometry instead (Route).
 */
export type Poly = {
	points: PolyVertex[];
};

/**
 * The handle fields a vertex of {@link Poly} may hold, in the order they
 * are checked and reported: every field of PolyVertex beyond its `x` / `y`.
 */
export const VERTEX_HANDLE_KEYS = exhaustiveKeysOf<
	Omit<PolyVertex, keyof Point>
>()(["handleIn", "handleOut"] as const);

/**
 * Type guard for {@link Poly}: a `points` array whose every element is a
 * vertex whose handles, where present, are points of finite numbers
 * (isPolyVertex). A connector's state passes it too, its waypoints being
 * vertices without handles.
 *
 * @param value - The object to check; extra properties, on it and on its
 *   vertices, are allowed. A vertex with a malformed handle
 *   (`handleIn: "x"`) fails it
 */
export const isPoly = (value: unknown): value is Poly =>
	isObject(value) &&
	"points" in value &&
	isArray(value.points) &&
	value.points.every((vertex) => isPolyVertex(vertex));
