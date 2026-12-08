import { CONNECTOR_LABEL_TEXT_SLOT_ID } from "@jiscribe/doc/model/objects/connector/ConnectorDoc";

import {
	omitConnectorLabelPlacement,
	readConnectorLabel,
	type ConnectorState,
} from "../../states/objects/connector/ConnectorState";

/**
 * The connector with its label taken away: the connector's `"textSlot"` part
 * kind's `delete`, which a Delete of the picked label and a label edit
 * committed empty (commitTextEditIfNeeded) both go through. The label's style stays on its slot, so typing
 * a new one restores the look — the typography and the box style alike; its
 * placement goes, since it describes a label that no longer exists and would
 * pin the next one to the old spot.
 *
 * @param connector - The connector to clear
 * @returns A fresh connector with `text.label.text` emptied and
 *   `text.label.position` / `text.label.offset` dropped
 */
export const clearConnectorLabel = (
	connector: ConnectorState,
): ConnectorState => {
	return {
		...connector,
		text: {
			[CONNECTOR_LABEL_TEXT_SLOT_ID]: {
				...omitConnectorLabelPlacement(readConnectorLabel(connector)),
				text: "",
			},
		},
	};
};
