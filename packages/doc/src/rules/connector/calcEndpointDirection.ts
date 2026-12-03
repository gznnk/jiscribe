import {
	snapToDirection,
	type OrthogonalDirection,
	type Point,
} from "@jiscribe/geometry";

import {
	calcConnectPointDirection,
	calcEdgeAnchorDirection,
	calcExtraConnectPointDirection,
} from "./calcConnectPoint";
import type { EndpointOwner } from "../../model/objects/connector/EndpointOwner";
import type { ExtraConnectPoint } from "../../model/objects/connector/ExtraConnectPoint";
import type { AnchorSpec } from "../../model/objects/types/EndpointRef";
import { isConnectPointId } from "../../model/objects/types/EndpointRef";
import { readTransformedFrame } from "../geometry/readTransformedFrame";

/**
 * Determines an endpoint's outward direction — the direction the line has to leave it in.
 *
 * For connectPoint (edge anchor), the anchor's own outward normal transformed by the shape's
 * rotation and flip. Deriving it from the anchor id rather than "shape center → resolved endpoint"
 * keeps it exact when an anchor region moves the anchor off the bounding-box edge midpoint.
 * An anchor the shape's type declares itself (the brace's `tip`) uses the declared outward vector
 * the same way, and an edge anchor uses its side's normal — the same for every ratio along that
 * side. Cases without an owning shape such as center / free fall back to the direction toward the
 * other point.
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
	const frame =
		(anchor.kind === "edge" || anchor.kind === "connectPoint") && obj
			? readTransformedFrame(obj)
			: null;
	if (anchor.kind === "edge" && frame) {
		return calcEdgeAnchorDirection(frame, anchor.side);
	}
	if (anchor.kind === "connectPoint" && frame) {
		if (isConnectPointId(anchor.id)) {
			return calcConnectPointDirection(frame, anchor.id);
		}
		const declared = extraConnectPoints?.find(
			(candidate) => candidate.id === anchor.id,
		);
		if (declared) {
			return calcExtraConnectPointDirection(frame, declared);
		}
	}
	return snapToDirection(toward.x - point.x, toward.y - point.y);
};
