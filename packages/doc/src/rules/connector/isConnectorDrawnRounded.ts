import { isConnectorDrawnOrthogonal } from "./isConnectorDrawnOrthogonal";
import { isRoundedRouting } from "../../model/objects/types/ConnectorRouting";
import type { ConnectorRouting } from "../../model/objects/types/ConnectorRouting";
import type { EndpointRef } from "../../model/objects/types/EndpointRef";

/**
 * Whether the connector's line is drawn with its corners rounded — which, like
 * isConnectorDrawnOrthogonal, is not the same question as what `routing` says: a self-loop
 * carrying `"curved"` is drawn as a right-angled loop, and the corners of that loop are rounded.
 *
 * @param connector - Endpoint references and the routing field; the shapes they own are not needed
 * @returns True for either rounded routing, and for `"curved"` on a line drawn at right angles
 */
export const isConnectorDrawnRounded = (connector: {
	source: EndpointRef;
	target: EndpointRef;
	routing?: ConnectorRouting;
}): boolean =>
	isRoundedRouting(connector.routing) ||
	(connector.routing === "curved" && isConnectorDrawnOrthogonal(connector));
