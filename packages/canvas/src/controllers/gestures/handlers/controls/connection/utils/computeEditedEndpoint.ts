import {
	type AnchorSpec,
	type EndpointRef,
	resolveEndpoint,
	toEquivalentEdgeAnchor,
	PRECISION,
} from "@jiscribe/doc";
import { roundToDecimal, type Point } from "@jiscribe/geometry";

import {
	calcNearestAnchor,
	type AnchorExclusion,
	type AnchorSnapContext,
} from "./calcNearestAnchor";
import type { ObjectState } from "../../../../../../states/objects/base/ObjectState";
import type { ConnectorState } from "../../../../../../states/objects/connector/ConnectorState";
import { readTransformedFrame } from "../../../../../../states/objects/utils/readTransformedFrame";

/**
 * What one end of a self-loop has to keep off: the center, which a self-loop may
 * not use on either end, and the place its other end stands on.
 */
const toSelfLoopExclusion = (otherEndAnchor: AnchorSpec): AnchorExclusion => ({
	center: true,
	connectPointId:
		otherEndAnchor.kind === "connectPoint" ? otherEndAnchor.id : undefined,
	// An edge midpoint is also an edge position, so excluding it by id is not
	// enough: this end has to be kept off the ratio it stands on too.
	edge: toEquivalentEdgeAnchor(otherEndAnchor) ?? undefined,
});

/**
 * Moves a self-loop's fixed end off the center, to the place across the shape from
 * the dragged one. Any other fixed end comes back as it is.
 */
const pinSelfLoopFixedEnd = (
	fixedEndpoint: EndpointRef,
	editedEndpoint: EndpointRef,
	object: ObjectState,
	context: AnchorSnapContext | undefined,
): EndpointRef => {
	if (
		fixedEndpoint.owner === undefined ||
		fixedEndpoint.anchor.kind !== "center"
	) {
		return fixedEndpoint;
	}
	const frame = readTransformedFrame(object);
	// Where the dragged end landed, not the cursor: a drop on the middle of the shape
	// has nothing across from it.
	const editedPoint = resolveEndpoint(
		editedEndpoint,
		frame,
		object.features?.geometry,
		context?.outline,
		context?.anchorRegion,
		context?.extraConnectPoints,
	);
	// Every connectable type is a frame, so this only narrows the types.
	if (!frame || !editedPoint) {
		return fixedEndpoint;
	}
	return {
		owner: fixedEndpoint.owner,
		anchor: calcNearestAnchor(
			object,
			2 * frame.cx - editedPoint.x,
			2 * frame.cy - editedPoint.y,
			toSelfLoopExclusion(editedEndpoint.anchor),
			context,
		),
	};
};

/**
 * Pure function that returns a new ConnectorState with the connector's edited
 * endpoint updated according to the cursor position and the hovered target.
 * - If hoveredTarget exists, connect to its nearest anchor (OwnedEndpointRef).
 * - Otherwise use a FreeAnchor at the (rounded) cursor position.
 * The intermediate waypoints (points) are kept as-is, and so is the fixed endpoint
 * but for the one case below.
 *
 * When the hover target is the same object as the fixed side (self-loop), the
 * fixed side's anchor and center are excluded from the candidates so the connector
 * always attaches somewhere else (prevents center-to-center / same-point
 * degeneration). A fixed side that stands on the center is moved to an edge as well:
 * a document holding a self-loop with a center anchor is refused when it is opened
 * again (checkSemantics).
 *
 * Resolving the hover target and reading its geometry from the registries (both
 * depend on state.objects / the registries) is done by the caller; passing them in
 * already resolved keeps this function pure.
 *
 * @param baseConnector - The connector to derive the new state from; its fixed end
 *   and waypoints are carried over, the fixed end moved only off the center of a self-loop.
 *   Pass the connector as the drag found it, or an end so moved never returns to the center
 * @param endpointToUpdate - Which end the cursor is dragging
 * @param cursor - The dragged end's position in world coordinates
 * @param hoveredTarget - The shape under the cursor, or null to land the end free
 * @param fixedEndpoint - The end that is not being dragged; read only to recognize
 *   a self-loop and to keep the two ends apart
 * @param hoveredTargetContext - The hovered shape's outline / anchor region /
 *   declared points and the viewport zoom, which together decide how the cursor
 *   snaps; omitted = bounding-box geometry at zoom 1
 * @returns A new connector state with the dragged end rewritten, and the fixed one
 *   too where it would leave a self-loop on the center
 */
export function computeEditedEndpoint(
	baseConnector: ConnectorState,
	endpointToUpdate: "source" | "target",
	cursor: Point,
	hoveredTarget: { id: string; object: ObjectState } | null,
	fixedEndpoint?: EndpointRef,
	hoveredTargetContext?: AnchorSnapContext,
): ConnectorState {
	const isSelfLoop =
		hoveredTarget != null && fixedEndpoint?.owner?.id === hoveredTarget.id;
	const exclude = isSelfLoop
		? toSelfLoopExclusion(fixedEndpoint.anchor)
		: undefined;

	const editedEndpoint: EndpointRef = hoveredTarget
		? {
				owner: { id: hoveredTarget.id },
				anchor: calcNearestAnchor(
					hoveredTarget.object,
					cursor.x,
					cursor.y,
					exclude,
					hoveredTargetContext,
				),
			}
		: {
				anchor: {
					kind: "free",
					point: {
						x: roundToDecimal(cursor.x, PRECISION.COORDINATE),
						y: roundToDecimal(cursor.y, PRECISION.COORDINATE),
					},
				},
			};

	const baseFixedEndpoint =
		endpointToUpdate === "source" ? baseConnector.target : baseConnector.source;
	const resultFixedEndpoint = isSelfLoop
		? pinSelfLoopFixedEnd(
				baseFixedEndpoint,
				editedEndpoint,
				hoveredTarget.object,
				hoveredTargetContext,
			)
		: baseFixedEndpoint;

	return {
		...baseConnector,
		source:
			endpointToUpdate === "source" ? editedEndpoint : resultFixedEndpoint,
		target:
			endpointToUpdate === "target" ? editedEndpoint : resultFixedEndpoint,
	} as ConnectorState;
}
