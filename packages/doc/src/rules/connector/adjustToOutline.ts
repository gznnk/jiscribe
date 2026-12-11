import {
	calcOutlinePointTowardForPolygon,
	calcOutlinePointTowardForRotatedEllipse,
	calcOutlinePointTowardForRotatedFrame,
	convertTransformedFrameToEllipse,
	isTransformedFrame,
	type Point,
	type TransformedFrame,
} from "@jiscribe/geometry";

import type { EndpointOwner } from "../../model/objects/connector/EndpointOwner";
import type { GeometryType } from "../../model/objects/types/GeometryType";

/** Snaps onto the outline the shape's box implies, returning null where the line misses it. */
type OutlineSnapper = (frame: TransformedFrame, toward: Point) => Point | null;

const snapToFrameOutline: OutlineSnapper = (frame, toward) =>
	calcOutlinePointTowardForRotatedFrame(frame, toward);

const snapToEllipseOutline: OutlineSnapper = (frame, toward) =>
	calcOutlinePointTowardForRotatedEllipse(
		convertTransformedFrameToEllipse(frame),
		toward,
	);

/**
 * The outline each geometry's box implies, one entry per GeometryType so that a
 * geometry added to the union has to declare its own. `null` marks a geometry
 * whose box is no outline to snap to: `none` has no box at all, `poly` is
 * only ever adjusted through the real polygon its type declares, and `route`
 * (a connector) is never an endpoint's owner.
 * `point` shares the frame calculation — its box is derived from the content
 * rather than stored, but the drawn extent is the same rectangle. The
 * counterpart of `calcConnectPoint`'s table for an edge-anchored endpoint.
 */
const outlineSnapperByGeometry: Record<GeometryType, OutlineSnapper | null> = {
	none: null,
	rect: snapToFrameOutline,
	ellipse: snapToEllipseOutline,
	poly: null,
	route: null,
	point: snapToFrameOutline,
};

/**
 * Snaps a center-anchored endpoint onto a point on the outline of a
 * rect / point / ellipse shape. Call only when the anchor is center. Takes a single
 * target shape rather than the whole objects map so memoization can depend on
 * that shape alone.
 *
 * @param point - The resolved endpoint (usually the shape's center)
 * @param toward - The point used as the direction the line "heads toward" when computing the intersection with the outline
 * @param obj - The shape the endpoint references. null/undefined if unreferenced (in which case point is returned as-is)
 * @param outline - The shape's local outline polygon (the type's `outline`).
 *   When present, the endpoint snaps onto that true outline; omitted = rect/point/ellipse handling
 * @returns The point snapped onto the outline. null if there is no intersection, e.g. toward is inside the shape. For shapes with neither an outline nor rect/point/ellipse geometry, the original point without adjustment
 */
export const adjustToOutline = (
	point: Point,
	toward: Point,
	obj: EndpointOwner | null | undefined,
	outline?: readonly Point[] | null,
): Point | null => {
	if (!obj) {
		return point;
	}
	// The owner carries its features descriptor, so the outline geometry is read
	// from it directly — no type lookup. Read before the frame check narrows the
	// owner to a bare frame.
	const geometry = obj.features?.geometry;

	// Check if object has valid TransformedFrame properties (required for both rect and ellipse)
	if (!isTransformedFrame(obj)) {
		return point;
	}

	// Non-rectangular shapes provide a true outline polygon; snap onto it. The
	// polygon already carries rotation/flip via the object's transform.
	if (outline && outline.length >= 2) {
		return calcOutlinePointTowardForPolygon(outline, obj, toward);
	}

	const snapToOutline = geometry ? outlineSnapperByGeometry[geometry] : null;
	if (!snapToOutline) {
		return point;
	}

	return snapToOutline(obj, toward);
};
