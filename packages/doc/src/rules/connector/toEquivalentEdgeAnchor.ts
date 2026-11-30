import { isConnectPointId } from "../../model/objects/types/EndpointRef";
import type {
	ConnectPointId,
	EdgeAnchorSide,
	EdgeAnchorSpec,
	AnchorSpec,
} from "../../model/objects/types/EndpointRef";

/** The side each built-in edge midpoint sits on the middle of. */
const edgeSideByConnectPointId: Record<ConnectPointId, EdgeAnchorSide> = {
	topCenter: "top",
	rightCenter: "right",
	bottomCenter: "bottom",
	leftCenter: "left",
};

/**
 * Restates an anchor as the edge anchor that resolves to the very same place, so
 * a rule written over edge positions still catches an anchor of another kind
 * standing on one (a self-loop keeping its two ends apart, say).
 *
 * @param anchor The anchor to restate; an edge anchor is returned as-is and a
 *   built-in edge midpoint becomes `t` 0.5 on its side
 * @returns The equivalent edge anchor, or null when the anchor holds no edge
 *   position of its own: a center, a free point, or a connectPoint id the owner's
 *   type declares (where the type, not the edge, decides the position)
 */
export const toEquivalentEdgeAnchor = (
	anchor: AnchorSpec,
): EdgeAnchorSpec | null => {
	if (anchor.kind === "edge") {
		return anchor;
	}
	if (anchor.kind === "connectPoint" && isConnectPointId(anchor.id)) {
		return { kind: "edge", side: edgeSideByConnectPointId[anchor.id], t: 0.5 };
	}
	return null;
};
