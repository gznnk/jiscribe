import {
	CONNECTOR_LABEL_TEXT_SLOT_ID,
	type ConnectorFeatures,
	type ConnectorLabel,
} from "@jiscribe/doc/model/objects/connector/ConnectorDoc";
import type { ConnectorRouting } from "@jiscribe/doc/model/objects/types/ConnectorRouting";
import type { EndpointRef } from "@jiscribe/doc/model/objects/types/EndpointRef";
import { richTextLength } from "@jiscribe/doc/rules/text/rich/richText";

import type { CreateObjectState } from "../types/CreateObjectState";

// eslint-disable-next-line @typescript-eslint/no-unused-vars
declare const ConnectorStateBrand: unique symbol;

/**
 * Runtime state for a connector, linking a source and target endpoint.
 *
 * Its label is the one slot of `text`, in the doc's `label` shape
 * (ConnectorLabel): the text, its typography, its placement along the path
 * and its box style, the fields beyond TextSlot's loaded onto the slot (see
 * TextSlots). The slot is always there, a `text.label.text` without characters
 * meaning no label; every writer that builds a connector keeps that. An empty label holds
 * no placement (`position` / `offset`), which the mapper and the state validator
 * enforce; the one exception is the draft-grafted objects a text-editing session
 * draws (graftTextEditDraft), where a label being created carries the placement
 * it will be committed with.
 */
export type ConnectorState = CreateObjectState<
	typeof ConnectorFeatures,
	typeof ConnectorStateBrand,
	{
		source: EndpointRef;
		target: EndpointRef;
		routing?: ConnectorRouting;
		/** The label, as the one slot {@link CONNECTOR_LABEL_TEXT_SLOT_ID}; text without characters means no label, and holds no `position` / `offset`. */
		text: { [CONNECTOR_LABEL_TEXT_SLOT_ID]: ConnectorLabel };
	}
>;

/**
 * The connector's label slot, the one way it is read off the state.
 *
 * @param connector - The connector to read; the slot is always present
 * @returns `connector.text.label` itself, its `text` "" when there is no label
 */
export const readConnectorLabel = (
	connector: Pick<ConnectorState, "text">,
): ConnectorLabel => connector.text[CONNECTOR_LABEL_TEXT_SLOT_ID];

/**
 * Whether the connector carries label text, the one test of "has a label"
 * (an emptied label kept for its styles has none).
 *
 * @param connector - The connector to read; its `text.label` is always present
 * @returns True when the label holds any character, whichever form its text is in; runs holding none are no label
 */
export const hasConnectorLabelText = (
	connector: Pick<ConnectorState, "text">,
): boolean => richTextLength(readConnectorLabel(connector).text) > 0;

/**
 * The label without its placement, the form an empty label is held in (see
 * ConnectorState): its text and styles kept, `position` / `offset` dropped.
 *
 * @param label - The label slot to strip; not modified
 * @returns A fresh label; equal in content to `label` when it holds no placement
 */
export const omitConnectorLabelPlacement = (
	label: ConnectorLabel,
): ConnectorLabel => {
	const { position: _omittedPosition, offset: _omittedOffset, ...rest } = label;
	return rest;
};

/**
 * Type guard to check if an object is ConnectorState.
 *
 * Connectors structurally pass isPoly (their points array holds only
 * intermediate waypoints), so callers computing geometry must check this
 * guard before isPoly to resolve the endpoints correctly.
 *
 * @param obj - The object to check
 * @returns True if the object is ConnectorState, false otherwise
 */
export const isConnectorState = (obj: unknown): obj is ConnectorState => {
	return (
		typeof obj === "object" &&
		obj !== null &&
		"type" in obj &&
		obj.type === "connector" &&
		"source" in obj &&
		"target" in obj
	);
};
