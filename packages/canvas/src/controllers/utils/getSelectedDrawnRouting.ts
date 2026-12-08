import type { ConnectorRouting } from "@jiscribe/doc/model/objects/types/ConnectorRouting";
import { isConnectorDrawnOrthogonal } from "@jiscribe/doc/rules/connector/isConnectorDrawnOrthogonal";
import { isConnectorDrawnRounded } from "@jiscribe/doc/rules/connector/isConnectorDrawnRounded";

import { getSelectedRouting } from "./getSelectedRouting";
import type { ConnectorState } from "../../states/objects/connector/ConnectorState";
import type { CanvasControllerState } from "../CanvasTypes";
import { getSelectedConnectorId } from "../selection/readers/getSelectedConnectorId";

/**
 * The routing value that names the line the selected connector is drawn with, for the UI to light.
 * It differs from getSelectedRouting only where the line is drawn at right angles against the
 * field (isConnectorDrawnOrthogonal): `"orthogonalRounded"` when its corners are drawn rounded
 * (isConnectorDrawnRounded — a rounded field, or `"curved"` on a self-loop), `"orthogonal"`
 * otherwise.
 *
 * @param selection - The selection and the objects it names; a selection that is not a lone connector gives the orthogonal default
 */
export const getSelectedDrawnRouting = (
	selection: Pick<CanvasControllerState, "selection" | "objects">,
): ConnectorRouting => {
	const routing = getSelectedRouting(selection);
	const connectorId = getSelectedConnectorId(selection);
	if (connectorId === null) {
		return routing;
	}
	const connector = selection.objects[connectorId] as ConnectorState;
	if (!isConnectorDrawnOrthogonal(connector)) {
		return routing;
	}
	return isConnectorDrawnRounded(connector)
		? "orthogonalRounded"
		: "orthogonal";
};
