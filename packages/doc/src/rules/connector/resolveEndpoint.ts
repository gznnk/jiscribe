import type { Point, Rect, TransformedFrame } from "@jiscribe/geometry";

import {
	calcConnectPoint,
	calcEdgeAnchorPoint,
	calcExtraConnectPoint,
} from "./calcConnectPoint";
import type { ExtraConnectPoint } from "../../model/objects/connector/ExtraConnectPoint";
import type { EndpointRef } from "../../model/objects/types/EndpointRef";
import { isConnectPointId } from "../../model/objects/types/EndpointRef";
import type { GeometryType } from "../../model/objects/types/GeometryType";

/**
 * Resolves an EndpointRef to a Point coordinate. It takes the one shape the
 * endpoint references, already resolved to its frame, rather than the whole
 * objects map, so memoization keyed only on that shape works.
 *
 * Supported anchor kinds:
 * - free: returns the specified point as-is
 * - center: returns the referenced shape's center point (cx, cy)
 * - connectPoint: returns the specified connection point — one of the four edge
 *   anchors (topCenter / rightCenter / …) or a point the shape's type declares
 *   itself (the brace's `tip`)
 * - edge: returns a free position along one of the shape's local edges, given as
 *   a side and a ratio along it
 *
 * A connectPoint id that is neither builtin nor declared resolves to the shape's
 * center rather than failing, so a doc written against a build where the shape
 * declared more points still draws its connectors.
 *
 * @param endpoint - The endpoint reference to resolve. Carries the anchor kind
 *   (free / center / connectPoint)
 * @param frame - The frame of the shape the endpoint references, as it is drawn.
 *   null/undefined when unreferenced (free), not found, or not a frame
 * @param geometry - The shape's `features.geometry`, which picks the outline an
 *   anchor lands on when no outline polygon is given; undefined reads as a rectangle
 * @param outline - The shape's local outline polygon (the type's `outline`).
 *   When present, a connectPoint or edge anchor snaps onto the true edge; omitted =
 *   the edge the shape's geometry draws (the box for a rect, the arc for an
 *   ellipse). Not consulted for extra points
 * @param anchorRegion - The shape's local anchor region (the type's
 *   `anchorRegion`). Centers the edge anchors on that band, and
 *   spreads an edge anchor's ratio over it, instead of the bounding box;
 *   omitted = full bounding box
 * @param extraConnectPoints - The shape's declared extra anchors, in local
 *   coordinates; omitted = the four
 *   edge anchors only
 * @returns The resolved coordinate, or null for an owned endpoint with no frame
 */
export const resolveEndpoint = (
	endpoint: EndpointRef,
	frame: TransformedFrame | null | undefined,
	geometry: GeometryType | undefined,
	outline?: readonly Point[] | null,
	anchorRegion?: Rect | null,
	extraConnectPoints?: readonly ExtraConnectPoint[] | null,
): Point | null => {
	// FreeAnchor: point is directly specified
	if (endpoint.anchor.kind === "free") {
		return endpoint.anchor.point;
	}

	// For owned endpoints, the owner's frame must be provided
	if (!frame) {
		return null;
	}

	// CenterAnchor: use the shape's center point
	if (endpoint.anchor.kind === "center") {
		return { x: frame.cx, y: frame.cy };
	}

	// EdgeAnchor: a free position along one of the shape's local edges
	if (endpoint.anchor.kind === "edge") {
		return calcEdgeAnchorPoint(
			frame,
			endpoint.anchor,
			geometry,
			outline,
			anchorRegion,
		);
	}

	// ConnectPointAnchor: a named point on the shape — an edge anchor or one the
	// shape's type declares. The center is never a connectPoint id (it is its own
	// kind === "center" anchor).
	if (endpoint.anchor.kind === "connectPoint") {
		const anchorId = endpoint.anchor.id;
		if (isConnectPointId(anchorId)) {
			return calcConnectPoint(frame, anchorId, geometry, outline, anchorRegion);
		}
		const declared = extraConnectPoints?.find(
			(candidate) => candidate.id === anchorId,
		);
		if (declared) {
			return calcExtraConnectPoint(frame, declared);
		}

		// Undeclared id: degrade to the center instead of dropping the connector.
		return { x: frame.cx, y: frame.cy };
	}

	return null;
};
