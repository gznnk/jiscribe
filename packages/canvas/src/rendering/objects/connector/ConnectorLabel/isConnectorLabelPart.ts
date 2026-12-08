import { CONNECTOR_LABEL_TEXT_SLOT_ID } from "@jiscribe/doc/model/objects/connector/ConnectorDoc";

import { readTextSlotPart } from "../../utils/partAddress";

/**
 * Whether a hit target is a connector's label box: the connector kind carrying
 * the address of its label's text slot, as ConnectorLabel marks the box. The one
 * test the gesture handlers (`event.targetKind` / `event.targetPart`), the hover
 * stack (`hovered.kind` / `hovered.part`) and image export (the box's
 * `data-kind` / `data-part`) share.
 *
 * @param targetKind - The target's `data-kind`; anything but `"connector"` is no
 *   label box, whatever its address
 * @param targetPart - The target's `data-part`; undefined (none found, a press on
 *   the bare line) is no label box
 * @returns True only for `"connector"` with `textSlot:label`
 */
export const isConnectorLabelPart = (
	targetKind: string | undefined,
	targetPart: string | undefined,
): boolean =>
	targetKind === "connector" &&
	readTextSlotPart(targetPart) === CONNECTOR_LABEL_TEXT_SLOT_ID;
