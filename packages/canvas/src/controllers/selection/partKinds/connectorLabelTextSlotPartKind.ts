import { CONNECTOR_LABEL_TEXT_SLOT_ID } from "@jiscribe/doc/model/objects/connector/ConnectorDoc";
import type { Rect } from "@jiscribe/geometry";

import { createTextSlotPartKindDefinition } from "./textSlotPartKind";
import {
	listConnectorDrawnLinePoints,
	resolveConnectorPointsCached,
	resolveEndpointOwner,
} from "../../../rendering/objects/connector/geometry/endpoints";
import {
	resolveConnectorLabelAnchor,
	resolveConnectorLabelRect,
} from "../../../rendering/objects/connector/geometry/label/connectorLabelLayout";
import type {
	ObjectPartKindDefinition,
	ObjectPartPlacementContext,
} from "../../../rendering/objects/registry/ObjectPartKindRegistry";
import { IDENTITY_PART_PLACEMENT_TRANSFORM } from "../../../rendering/objects/registry/ObjectPartKindRegistry";
import {
	hasConnectorLabelText,
	readConnectorLabel,
	type ConnectorState,
} from "../../../states/objects/connector/ConnectorState";
import { TEXT_STYLE_INTENT_KINDS } from "../../style/StyleIntent";
import { CONNECTOR_STYLE_TABLE } from "../../style/tables/connectorStyleTable";
import { clearConnectorLabel } from "../../utils/clearConnectorLabel";
import type { ConnectorRouteRegistries } from "../../utils/VisualExtentRegistries";

/**
 * The style intent kinds a picked label receives: every `label.*` row of the
 * connector's style table, its box's, and the text kinds a slot of any type
 * receives (TEXT_STYLE_INTENT_KINDS), the ones the core text rows answer for
 * the label being among them.
 */
const CONNECTOR_LABEL_STYLE_INTENT_KINDS: ReadonlySet<string> = new Set([
	...Object.keys(CONNECTOR_STYLE_TABLE).filter((styleIntentKind) =>
		styleIntentKind.startsWith("label."),
	),
	...TEXT_STYLE_INTENT_KINDS,
]);

/**
 * The label's box inside its border, in world coordinates: where its text is
 * drawn and typed. The box itself is centered on the label's anchor along the
 * routed path, and the border is taken off all four sides, the box being
 * measured border included (resolveConnectorLabelRect).
 */
const calcConnectorLabelTextRegion = (
	connector: ConnectorState,
	objects: ObjectPartPlacementContext["objects"],
	registries: ConnectorRouteRegistries,
): Rect | null => {
	const resolved = resolveConnectorPointsCached(
		connector,
		resolveEndpointOwner(objects, connector.source),
		resolveEndpointOwner(objects, connector.target),
		registries.objectOutline,
		registries.objectAnchorRegion,
		registries.objectExtraConnectPoints,
		registries.objectGeometryKey,
	);
	if (!resolved) {
		return null;
	}
	const label = readConnectorLabel(connector);
	const anchor = resolveConnectorLabelAnchor(
		listConnectorDrawnLinePoints(resolved),
		label,
	);
	if (!anchor) {
		return null;
	}
	const borderBox = resolveConnectorLabelRect(anchor, label);
	const borderWidth = label.strokeWidth ?? 0;
	return {
		x: borderBox.x + borderWidth,
		y: borderBox.y + borderWidth,
		width: borderBox.width - borderWidth * 2,
		height: borderBox.height - borderWidth * 2,
	};
};

/**
 * The `"textSlot"` part kind of the connector, whose one slot is its label
 * ({@link CONNECTOR_LABEL_TEXT_SLOT_ID}). Registered by applyObjectDefinition
 * for the `features.text: "pathLabel"` the connector declares, handing it the
 * registries the path is routed through.
 *
 * Unlike a shape's slot:
 * - `has` and `list` hold the label only while it has text, so an empty label
 *   is no part to pick, delete or step onto (the pick of one being typed into
 *   lives with the session, reconcileSelection), nor one a text style written
 *   over the whole connector lands on (resolveTextSlotIds)
 * - it declares `place` rather than `region` / `regions`: the box lies along the
 *   routed path in world coordinates, not in a box of the connector's own, and
 *   is worked out against the objects the path is routed between
 * - a pick receives the `label.*` style kinds of its box beside the text kinds
 * - Delete takes the label away the way emptying it in the editor does
 *   (clearConnectorLabel)
 *
 * @param registries - The canvas's registries the label's path is resolved
 *   through, the bundle the renderer routes with; read when a place is asked
 *   for, so types registered after the connector count
 * @returns A definition to register under the connector's type
 */
export const createConnectorLabelTextSlotPartKind = (
	registries: ConnectorRouteRegistries,
): ObjectPartKindDefinition<ConnectorState> => ({
	...createTextSlotPartKindDefinition<ConnectorState>(),

	has: (connector, partId) =>
		partId === CONNECTOR_LABEL_TEXT_SLOT_ID && hasConnectorLabelText(connector),

	list: (connector) =>
		hasConnectorLabelText(connector) ? [CONNECTOR_LABEL_TEXT_SLOT_ID] : [],

	place: (connector, partId, { objects }) => {
		if (partId !== CONNECTOR_LABEL_TEXT_SLOT_ID) {
			return null;
		}
		const region = calcConnectorLabelTextRegion(connector, objects, registries);
		return region === null
			? null
			: { region, transform: IDENTITY_PART_PLACEMENT_TRANSFORM };
	},

	styleIntentKinds: CONNECTOR_LABEL_STYLE_INTENT_KINDS,

	delete: (connector) => ({ object: clearConnectorLabel(connector) }),
});
