import { mapPolyVertex, type Point, type PolyVertex } from "@jiscribe/geometry";

import type { ObjectFeatures } from "../../model/objects/types/ObjectFeatures";
import { isSemanticError } from "../../model/types/SemanticDiagnostic";
import type { ObjectDocDefinition } from "../../plugin/ObjectDocDefinition";
import {
	roundDocPoints,
	roundDocPolyVertices,
} from "../../rules/rounding/roundDocNumbers";
import { DocOperationError } from "../errors";

// The vertex list every op writes, checked, copied and stored here so no op restates
// another's rules.

/** Below this no poly type has a shape at all, whatever its own validator asks for. */
const MINIMUM_POLY_POINTS = 2;

/** A vertex copied with its coordinates and the handles it holds, nothing else. */
const copyPolyVertex = (vertex: PolyVertex): PolyVertex =>
	mapPolyVertex(
		vertex,
		(point) => point,
		(offset) => offset,
	);

/** The handle fields a vertex may hold, checked in this order. */
const VERTEX_HANDLE_KEYS = ["handleIn", "handleOut"] as const;

/** Whether a coordinate pair, a vertex's or a handle's, is two finite numbers. */
const isFinitePair = (point: Point): boolean =>
	Number.isFinite(point.x) && Number.isFinite(point.y);

/**
 * The first handle among `points` that is held, as `points[i].handleIn` or
 * `.handleOut`, and fails `isRefused`; undefined when none does.
 */
const findHandle = (
	points: readonly PolyVertex[],
	isRefused: (handle: Point) => boolean,
): string | undefined => {
	for (const [index, vertex] of points.entries()) {
		for (const handleKey of VERTEX_HANDLE_KEYS) {
			const handle = vertex[handleKey];
			if (handle !== undefined && isRefused(handle)) {
				return `points[${index}].${handleKey}`;
			}
		}
	}
	return undefined;
};

/**
 * Check a vertex list against the type meant to hold it, and hand back a copy the doc can own.
 * Shared by `setPoints` and by `addObject`, where `points` replaces the outline the factory
 * would otherwise decide.
 *
 * The count is checked twice over: 2 here, then whatever the type's own `validateDoc` demands
 * (3 for a polygon, which is closed), so the minimum stays in one place — the type — rather
 * than being restated per call site. The handles are checked here alone: the type's own
 * diagnostics reach the caller only where they are about `points` as a whole.
 *
 * @param subjectName - What the error messages name: an object's id when it already exists,
 *   the type name when it is about to be created
 * @param points - Vertices in world coordinates, in drawing order; the closing edge of a
 *   polygon is implied, so the first vertex is not repeated at the end. A vertex may carry
 *   `handleIn` / `handleOut` (offsets from it) only for a type declaring `features.curve`
 * @param definition - Definition of the type that is to hold them, whose `features.geometry`
 *   must be "poly"
 * @returns A fresh array of fresh vertices, so the caller's array is not aliased into the
 *   doc; each keeps the handles it was given, a zero offset included
 * @throws {@link DocOperationError} for a non-poly type, a coordinate or handle offset that is
 *   not finite, a handle given to a type not declaring `features.curve`, or too few vertices
 */
export const requirePolyPoints = (
	subjectName: string,
	points: readonly PolyVertex[],
	definition: ObjectDocDefinition,
): PolyVertex[] => {
	const { features } = definition;
	if (features.geometry !== "poly") {
		throw new DocOperationError(
			`${subjectName} ("${features.type}") is not built from vertices, so points cannot be set on it`,
		);
	}
	const invalidIndex = points.findIndex((point) => !isFinitePair(point));
	if (invalidIndex >= 0) {
		throw new DocOperationError(
			`${subjectName}: points[${invalidIndex}] is not a finite coordinate pair`,
		);
	}
	if (features.curve !== true) {
		const handlePath = findHandle(points, () => true);
		if (handlePath !== undefined) {
			throw new DocOperationError(
				`${subjectName}: ${handlePath} is a curve handle, which a "${features.type}" does not take: its vertices are plain { x, y } points`,
			);
		}
	}
	const invalidHandlePath = findHandle(
		points,
		(handle) => !isFinitePair(handle),
	);
	if (invalidHandlePath !== undefined) {
		throw new DocOperationError(
			`${subjectName}: ${invalidHandlePath} is not a finite offset pair`,
		);
	}
	if (points.length < MINIMUM_POLY_POINTS) {
		throw new DocOperationError(
			`${subjectName}: a shape built from vertices needs at least ${MINIMUM_POLY_POINTS} points, got ${points.length}`,
		);
	}

	const copied = points.map(copyPolyVertex);
	const pointDiagnostics = definition
		.validateDoc({ points: copied }, subjectName)
		.filter(
			(diagnostic) =>
				isSemanticError(diagnostic) && diagnostic.path.endsWith(".points"),
		);
	if (pointDiagnostics.length > 0) {
		throw new DocOperationError(
			`${subjectName}: ${pointDiagnostics.map((diagnostic) => diagnostic.message).join("; ")}`,
		);
	}
	return copied;
};

/**
 * Store a poly object's vertices the way the canvas saves them (PolyMapper): rounded
 * to the persisted precision, and an empty list as no `points` key at all — the
 * spelling of a connector the engine routes on its own.
 *
 * @param object - Mutated in place: a connector, polygon or polyline
 * @param points - Vertices or waypoints in world coordinates, copied rather than
 *   aliased; empty removes the key
 * @param features - The object's type's features: a type declaring `curve` keeps each
 *   vertex's handles, rounded like the coordinates (roundDocPolyVertices); any other
 *   keeps `x` / `y` alone (roundDocPoints)
 */
export const writeDocPoints = (
	object: Record<string, unknown>,
	points: readonly PolyVertex[],
	features: ObjectFeatures,
): void => {
	if (points.length === 0) {
		if ("points" in object) {
			delete object.points;
		}
		return;
	}
	object.points =
		features.curve === true
			? roundDocPolyVertices(points)
			: roundDocPoints(points);
};
