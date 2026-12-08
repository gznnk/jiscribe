import { CONNECTOR_LABEL_TEXT_SLOT_ID } from "@jiscribe/doc/model/objects/connector/ConnectorDoc";

import { SNAP_THRESHOLD_PX } from "./snap/findSnap";
import { snapLabelOffsetToLine } from "./snapLabelOffsetToLine";
import {
	calcConnectorLabelPlacement,
	type ConnectorLabelPlacement,
} from "../../../../rendering/objects/connector/geometry/label/calcConnectorLabelPlacement";
import { LINE_HIT_STROKE_WIDTH } from "../../../../rendering/objects/utils/hitStrokeWidth";
import {
	hasConnectorLabelText,
	readConnectorLabel,
	type ConnectorState,
} from "../../../../states/objects/connector/ConnectorState";
import type { CanvasControllerState } from "../../../CanvasTypes";
import type { ICanvasRegistries } from "../../../registries/ICanvasRegistries";
import { selectTextSlot } from "../../../selection/writers/selectTextSlot";
import { createLabelPlacementSlotFields } from "../../../utils/applyLabelPlacement";
import { collectConnectorDrawnLinePoints } from "../../../utils/calcConnectorBoundingBox";
import { closeStencilPopups } from "../../../utils/closeStencilPopups";
import type { CanvasEvent } from "../../registry/GestureHandlerTypes";

/**
 * Projects the double-clicked point onto the connector path, so a label created
 * from a bare-line double click is placed where it was aimed instead of at the
 * path midpoint. The path is resolved through the same registries the rendering
 * uses, and the offset snaps onto the line with a threshold of at least the hit
 * band's half width: a double click that can reach the connector at all creates
 * the label on the line, at any zoom and on any shape. The label drag keeps the
 * plain zoom-scaled threshold, its aim not being confined to the band.
 *
 * Only called for a connector without label text, which holds no placement
 * (ConnectorState). Returns null when the path cannot be resolved, leaving the
 * label on the default placement.
 *
 * @param state Canvas state, read for the objects (endpoint resolution) and the zoom
 * @param connector Connector whose line was double-clicked
 * @param event Double-click event; `last` is the clicked point in SVG coordinates
 * @param registries Per-canvas registries, read for the outline / anchor-region
 *   geometry the path resolution needs
 */
const calcPendingLabelPlacement = (
	state: CanvasControllerState,
	connector: ConnectorState,
	event: CanvasEvent,
	registries: ICanvasRegistries,
): ConnectorLabelPlacement | null => {
	const points = collectConnectorDrawnLinePoints(
		connector,
		state.objects,
		registries.objectOutline,
		registries.objectAnchorRegion,
		registries.objectExtraConnectPoints,
		registries.objectGeometryKey,
	);
	if (!points) {
		return null;
	}

	const placement = calcConnectorLabelPlacement(points, event.last);
	return placement
		? snapLabelOffsetToLine(
				placement,
				Math.max(
					SNAP_THRESHOLD_PX / state.viewport.zoom,
					LINE_HIT_STROKE_WIDTH / 2,
				),
			)
		: null;
};

/**
 * Shared doubleClick entry for starting connector label editing. Selects the
 * connector, then starts editing depending on whether a committed label exists:
 * no label → editing starts with the clicked point as the pending placement
 * (the draft's slot fields written alongside the text, createLabelPlacementSlotFields);
 * label present → editing starts only when the label box itself was hit,
 * otherwise the double click just selects. Editing picks the label's text slot
 * below the connector (see CanvasMode); a double click that just selects picks
 * nothing.
 *
 * Reached from two targets: the connector itself (ConnectorClickHandler, label
 * hit = isConnectorLabelPart) and the waypoint-insert handle sitting on the path
 * (ConnectorVertexInsertHandler, label hit resolved from the hover stack — the
 * handle covers the box at the default midpoint placement, so the recognizer
 * pairs the clicks but the pressed action cannot tell what is underneath).
 *
 * @param state Canvas state with any pending text edit already committed
 *   (both callers run under commitTextEditIfNeeded)
 * @param connectorId Target connector; a non-connector id is a no-op
 * @param event Double-click event; `last` (SVG coordinates) seeds the placement
 *   of a label being created
 * @param isLabelBoxHit Whether the double click landed on the committed label's
 *   box; decides re-edit vs select when label text exists
 * @param registries Per-canvas registries, forwarded to the placement calculation
 *   (unused when an existing label is re-edited)
 */
export const startConnectorLabelEdit = (
	state: CanvasControllerState,
	connectorId: string,
	event: CanvasEvent,
	isLabelBoxHit: boolean,
	registries: ICanvasRegistries,
): CanvasControllerState => {
	const connector = state.objects[connectorId];
	if (connector?.type !== "connector") {
		return state;
	}
	const connectorState = connector as ConnectorState;
	const hasLabelText = hasConnectorLabelText(connectorState);
	const selectedState = {
		...state,
		selection: { objectIds: [connectorId], part: null },
		multiSelectGroup: null,
		// Close the submenu / category flyout on selection change
		objectMenuOpenId: null,
		...closeStencilPopups(),
	};
	if (hasLabelText && !isLabelBoxHit) {
		return selectedState;
	}
	// A label being created starts where it was clicked; an existing one is
	// edited in place.
	const placement = hasLabelText
		? null
		: calcPendingLabelPlacement(
				selectedState,
				connectorState,
				event,
				registries,
			);
	return {
		...selectedState,
		// The owner is the connector written just above, its label's slot picked
		// below it (see CanvasMode).
		selection: selectTextSlot(
			selectedState.selection,
			connectorState,
			CONNECTOR_LABEL_TEXT_SLOT_ID,
		),
		mode: {
			kind: "textEdit",
			draft: {
				text: readConnectorLabel(connectorState).text,
				...(placement
					? {
							slotFieldsAlongsideText:
								createLabelPlacementSlotFields(placement),
						}
					: {}),
			},
		},
	};
};
