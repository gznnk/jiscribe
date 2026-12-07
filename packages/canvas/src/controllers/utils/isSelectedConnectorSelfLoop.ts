import { isSelfLoopConnector } from "@jiscribe/doc/rules/connector/isSelfLoopConnector";

import type { ConnectorState } from "../../states/objects/connector/ConnectorState";
import type { CanvasControllerState } from "../CanvasTypes";
import { getSelectedConnectorId } from "../selection/readers/getSelectedConnectorId";

/**
 * Whether the selected connector is a self-loop. Self-loops are drawn at right
 * angles only, so the routing UI offers just the right-angled values to them
 * (switching to straight would break them; see listRoutingOptions).
 *
 * @param selection - The selection and the objects it names; a selection that is not a lone connector gives false
 */
export const isSelectedConnectorSelfLoop = (
	selection: Pick<CanvasControllerState, "selection" | "objects">,
): boolean => {
	const connectorId = getSelectedConnectorId(selection);
	const connector =
		connectorId !== null ? selection.objects[connectorId] : undefined;
	if (!connector || connector.type !== "connector") {
		return false;
	}
	return isSelfLoopConnector(connector as ConnectorState);
};
