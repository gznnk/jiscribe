import { isPoint, type Point, type PolyVertex } from "@jiscribe/geometry";

import { VERTEX_HANDLE_KEYS } from "../../model/objects/types/Poly";
import { isRoute } from "../../model/objects/types/Route";
import type { SemanticDiagnostic } from "../../model/types/SemanticDiagnostic";

/**
 * One error per handle of `points` that is present but not an offset of finite
 * numbers, at the handle's own path. An absent handle, or one left undefined,
 * is a zero offset and passes.
 */
const validateVertexHandles = (
	points: readonly Point[],
	path: string,
): SemanticDiagnostic[] =>
	points.flatMap((vertex, index) =>
		VERTEX_HANDLE_KEYS.flatMap((handleKey): SemanticDiagnostic[] => {
			// Read as unknown: the vertex has only been checked to be a point.
			const handle: unknown = (vertex as PolyVertex)[handleKey];
			return handle === undefined || isPoint(handle)
				? []
				: [
						{
							path: `${path}.points[${index}].${handleKey}`,
							message:
								"must be an offset { x, y } of finite numbers from the vertex",
							severity: "error",
						},
					];
		}),
	);

/**
 * Validate a `points` array: every vertex a point, at least `minPoints` of them,
 * and each handle an offset of finite numbers. Used for polyline/polygon shapes
 * that require endpoint coordinates in their points array.
 *
 * @param o - The object doc, read as a plain record
 * @param path - JSON path of `o` itself; each diagnostic appends `.points` (and a
 *   vertex's position and handle name for a handle) to it
 * @param minPoints - Fewest vertices the type holds (2 for an open line, 3 for a closed shape)
 * @returns One error for a malformed or too short list; otherwise one per malformed handle
 */
export function validatePolyFields(
	o: Record<string, unknown>,
	path: string,
	minPoints: number,
): SemanticDiagnostic[] {
	// Points alone first: a malformed handle is reported at its own path below.
	if (!isRoute(o)) {
		return [
			{
				path: `${path}.points`,
				message: "must be a valid points array",
				severity: "error",
			},
		];
	}
	if (o.points.length < minPoints) {
		return [
			{
				path: `${path}.points`,
				message: `must have at least ${minPoints} points`,
				severity: "error",
			},
		];
	}
	return validateVertexHandles(o.points, path);
}

/**
 * Validate a connector's points (intermediate waypoints).
 * Since endpoint coordinates are held by the source/target EndpointRef, an empty array
 * (= a straight connector) is allowed, unlike polyline/polygon. `points` is optional and
 * defaults to an empty array, so an absent key is also valid; only a present-but-malformed
 * value is an error. Handles are not read: the parser's key check reports and drops them.
 */
export function validateWaypointFields(
	o: Record<string, unknown>,
	path: string,
): SemanticDiagnostic[] {
	if (!("points" in o) || o.points === undefined) {
		return [];
	}
	if (!isRoute(o)) {
		return [
			{
				path: `${path}.points`,
				message: "must be a valid points array",
				severity: "error",
			},
		];
	}
	return [];
}
