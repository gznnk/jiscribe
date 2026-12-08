import { CONNECTOR_LABEL_TEXT_SLOT_ID } from "@jiscribe/doc/model/objects/connector/ConnectorDoc";

import { TEXT_SLOT_PART_KIND } from "../../../../rendering/objects/registry/ObjectPartKindRegistry";
import type { ObjectPartSelection } from "../../CanvasSelection";

/**
 * The part selection a click on a connector's label box writes
 * (ConnectorClickHandler): one collapsed `"textSlot"` range over the label's
 * slot.
 *
 * @returns A part selection to put in `CanvasSelection.part`
 */
export const connectorLabelPartSelection = (): ObjectPartSelection => ({
	kind: TEXT_SLOT_PART_KIND,
	ranges: [
		{
			anchorId: CONNECTOR_LABEL_TEXT_SLOT_ID,
			focusId: CONNECTOR_LABEL_TEXT_SLOT_ID,
		},
	],
});
