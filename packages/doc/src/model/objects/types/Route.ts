import { isArray, isObject } from "@jiscribe/basic-validators";
import { isPoint, type Point } from "@jiscribe/geometry";

/**
 * The route geometry: the waypoints a line passes through, held as `points`
 * (connector). Unlike the poly geometry (Poly), a waypoint is a bare point and
 * carries no handles.
 */
export type Route = {
	points: Point[];
};

/**
 * Type guard for {@link Route}: a `points` array whose every element is a
 * point of numbers (isPoint).
 *
 * @param value - The object to check; extra properties, on it and on its
 *   points, are allowed, so a vertex carrying handles still passes (the
 *   handles are not looked at). An empty `points` array passes
 */
export const isRoute = (value: unknown): value is Route =>
	isObject(value) &&
	"points" in value &&
	isArray(value.points) &&
	value.points.every((point) => isPoint(point));
