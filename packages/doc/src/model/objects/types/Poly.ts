import { isArray, isObject } from "@jiscribe/basic-validators";
import {
	isPoint,
	isPolyVertex,
	type Point,
	type PolyVertex,
} from "@jiscribe/geometry";

import { exhaustiveKeysOf } from "../utils/exhaustiveKeys";

/**
 * Poly shape defined by an array of points.
 * Used for polyline and polygon.
 */
export type Poly = {
	points: Point[];
};

/**
 * The poly geometry of a type declaring `features.curve`: its vertices may carry
 * the handles that bend a segment into a cubic Bézier (PolyVertex).
 */
export type CurvedPoly = {
	points: PolyVertex[];
};

/**
 * The handle fields a vertex of {@link CurvedPoly} may hold, in the order they
 * are checked and reported: every field of PolyVertex beyond its `x` / `y`.
 */
export const VERTEX_HANDLE_KEYS = exhaustiveKeysOf<
	Omit<PolyVertex, keyof Point>
>()(["handleIn", "handleOut"] as const);

/**
 * Check if an object is a Poly.
 * Validates that the object has a points array with valid Point objects.
 *
 * @param obj - The object to check
 * @returns True if the object is a Poly, false otherwise
 */
export const isPoly = (obj: unknown): obj is Poly => {
	if (!isObject(obj)) {
		return false;
	}

	if (!("points" in obj)) {
		return false;
	}

	if (!isArray(obj.points)) {
		return false;
	}

	return obj.points.every((point) => isPoint(point));
};

/**
 * Type guard for {@link CurvedPoly}: a `points` array whose every element is a
 * vertex whose handles, where present, are points of finite numbers
 * (isPolyVertex).
 *
 * @param value - The object to check; extra properties, on it and on its
 *   vertices, are allowed, as {@link isPoly} allows them
 */
export const isCurvedPoly = (value: unknown): value is CurvedPoly =>
	isObject(value) &&
	"points" in value &&
	isArray(value.points) &&
	value.points.every((vertex) => isPolyVertex(vertex));
