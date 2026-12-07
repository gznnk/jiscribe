import type { ConnectorRouting } from "@jiscribe/doc/model/objects/types/ConnectorRouting";

import type { CanvasControllerState } from "../CanvasTypes";
import { getSelectedConnectorId } from "../selection/readers/getSelectedConnectorId";

/**
 * Returns the effective routing of the selected connector: the stored value, any of the four, or
 * `"orthogonal"` when it is omitted. This is the field, which a self-loop can hold apart from the
 * line it is drawn with (see getSelectedDrawnRouting).
 *
 * @param selection - The selection and the objects it names; a selection that is not a lone connector gives the orthogonal default
 */
export const getSelectedRouting = (
	selection: Pick<CanvasControllerState, "selection" | "objects">,
): ConnectorRouting => {
	const connectorId = getSelectedConnectorId(selection);
	const connector =
		connectorId !== null ? selection.objects[connectorId] : undefined;
	const routing = (connector as Record<string, unknown> | undefined)
		?.routing as ConnectorRouting | undefined;
	return routing ?? "orthogonal";
};
