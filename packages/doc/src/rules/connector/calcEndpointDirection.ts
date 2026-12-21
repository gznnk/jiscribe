import {
	snapToDirection,
	type OrthogonalDirection,
	type Point,
} from "@jiscribe/geometry";

import {
	calcConnectPointOutwardVector,
	calcEdgeAnchorOutwardVector,
	calcExtraConnectPointOutwardVector,
} from "./calcConnectPoint";
import type { EndpointOwner } from "../../model/objects/connector/EndpointOwner";
import type { ExtraConnectPoint } from "../../model/objects/connector/ExtraConnectPoint";
import type { AnchorSpec } from "../../model/objects/types/EndpointRef";
import { isConnectPointId } from "../../model/objects/types/EndpointRef";
import { readTransformedFrame } from "../geometry/readTransformedFrame";

/**
 * The outward vector an endpoint's anchor gives on its owner, unsnapped: the anchor kind's own
 * vector (calcConnectPointOutwardVector / calcEdgeAnchorOutwardVector /
 * calcExtraConnectPointOutwardVector), which the matching `*Direction` function snaps to an axis.
 *
 * Deriving it from the anchor rather than "shape center → resolved endpoint" keeps it exact when an
 * anchor region moves the anchor off the bounding-box edge midpoint.
 *
 * @param anchor - The endpoint's anchor spec; only `connectPoint` and `edge` give a vector
 * @param obj - The shape referenced by the endpoint; null/undefined, or one that is not a frame, gives none
 * @param extraConnectPoints - The shape's declared extra anchors; omitted, or an id absent from it, gives none
 * @returns The world-space vector — of length 1 for the four edge anchors and the sides, of the
 *   declared vector's length for an extra connect point — or null when the anchor decides no
 *   direction (center, free, a connect point the shape does not declare, no frame)
 */
export const calcEndpointOutwardVector = (
	anchor: AnchorSpec,
	obj: EndpointOwner | null | undefined,
	extraConnectPoints?: readonly ExtraConnectPoint[] | null,
): Point | null => {
	// Checked before the frame: center is the default anchor, and this runs for every connector
	// end on every drag frame.
	if (anchor.kind !== "edge" && anchor.kind !== "connectPoint") {
		return null;
	}
	const frame = obj ? readTransformedFrame(obj) : null;
	if (!frame) {
		return null;
	}
	if (anchor.kind === "edge") {
		return calcEdgeAnchorOutwardVector(frame, anchor.side);
	}
	if (isConnectPointId(anchor.id)) {
		return calcConnectPointOutwardVector(frame, anchor.id);
	}
	const declared = extraConnectPoints?.find(
		(candidate) => candidate.id === anchor.id,
	);
	if (declared) {
		return calcExtraConnectPointOutwardVector(frame, declared);
	}
	return null;
};

/**
 * Determines an endpoint's outward direction — the direction the line has to leave it in —
 * snapped to the nearest axis: the anchor's outward vector (calcEndpointOutwardVector) where it
 * gives one, otherwise (center / free and the like) the direction toward the other point.
 *
 * @param anchor - The endpoint's anchor spec. The kind changes how the outward direction is determined
 * @param point - The resolved endpoint coordinate
 * @param toward - The point the line heads to next (fallback basis when there is no shape info)
 * @param obj - The shape referenced by the endpoint. Used only when connectPoint and a frame shape
 * @param extraConnectPoints - The shape's declared extra anchors. Omitted, or an id absent from it, falls back to the
 *   direction toward `toward`
 * @returns The orthogonal direction in which the line exits at that endpoint
 */
export const calcEndpointDirection = (
	anchor: AnchorSpec,
	point: Point,
	toward: Point,
	obj: EndpointOwner | null | undefined,
	extraConnectPoints?: readonly ExtraConnectPoint[] | null,
): OrthogonalDirection => {
	const outward = calcEndpointOutwardVector(anchor, obj, extraConnectPoints);
	return outward
		? snapToDirection(outward.x, outward.y)
		: snapToDirection(toward.x - point.x, toward.y - point.y);
};
