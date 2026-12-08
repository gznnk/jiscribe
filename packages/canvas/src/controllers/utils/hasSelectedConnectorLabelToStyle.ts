import {
	hasConnectorLabelText,
	type ConnectorState,
} from "../../states/objects/connector/ConnectorState";
import type { CanvasControllerState } from "../CanvasTypes";
import { isTextSlotPart } from "../selection/partKinds/textSlotPartKind";
import { getSelectedConnectorId } from "../selection/readers/getSelectedConnectorId";

/**
 * Whether the selected connector has a label to style: one carrying text, or one
 * open for editing, which is still empty the moment a label is started. Every
 * row of both surfaces' label sections, and of the connector's text sections,
 * needs it: without it there is nothing to style, and the sections go with their
 * rows rather than standing over an empty body (their `isShown`).
 *
 * The only place the label is read raw. What a row *states* is the value of one
 * property, read through the style intent of that name (useSelectionStyle) so
 * the row and the write behind it address the same thing; presence is not a
 * style, so it is answered here.
 *
 * @param selection - The slice a section's `isShown` receives on either surface (PropertyPanelSelection, ObjectMenuSelection); a selection that is not a lone connector gives false. A picked text slot (`selection.part`) is the label being edited, or selected, which an empty label is only while it is edited
 */
export const hasSelectedConnectorLabelToStyle = (
	selection: Pick<CanvasControllerState, "selection" | "objects">,
): boolean => {
	const connectorId = getSelectedConnectorId(selection);
	if (connectorId === null) {
		return false;
	}
	return (
		isTextSlotPart(selection.selection.part) ||
		hasConnectorLabelText(selection.objects[connectorId] as ConnectorState)
	);
};
