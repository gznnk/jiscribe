import { isConnectorDrawnOrthogonal } from "./isConnectorDrawnOrthogonal";
import type { ConnectorRouting } from "../../model/objects/types/ConnectorRouting";
import type { EndpointRef } from "../../model/objects/types/EndpointRef";

/**
 * Whether the connector's line is drawn as a curve (resolveCurvedConnectorPath). A self-loop
 * carrying `"curved"` is not: it is drawn at right angles like every self-loop
 * (isConnectorDrawnOrthogonal), with its corners rounded (isConnectorDrawnRounded).
 *
 * @param connector - Endpoint references and the routing field; the shapes they own are not needed
 * @returns True for `routing: "curved"` on a connector that is not a self-loop
 */
export const isConnectorDrawnCurved = (connector: {
	source: EndpointRef;
	target: EndpointRef;
	routing?: ConnectorRouting;
}): boolean =>
	connector.routing === "curved" && !isConnectorDrawnOrthogonal(connector);
