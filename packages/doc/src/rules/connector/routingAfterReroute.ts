import type { LayoutGraphEdge } from "@jiscribe/layout";

import type { ConnectorRouting } from "../../model/objects/types/ConnectorRouting";

/** What each stored routing becomes once the route is laid again (see routingAfterReroute). */
const ROUTING_AFTER_REROUTE: Record<
	ConnectorRouting,
	ConnectorRouting | undefined
> = {
	orthogonal: undefined,
	orthogonalRounded: "orthogonalRounded",
	straight: undefined,
	straightRounded: "orthogonalRounded",
	curved: "curved",
};

/**
 * The `routing` a connector keeps once its path has been laid again (auto layout, routing around
 * shapes). The route laid is right-angled, and rounded corners survive it; a curved line stays
 * curved, its vertices dropped rather than replaced by the route's corners
 * (isRouterPathDrawnAfterReroute); anything else falls back to the `orthogonal` default.
 *
 * @param routing - The connector's routing before the reroute; undefined is the `orthogonal` default
 * @returns `"orthogonalRounded"` when `routing` was either rounded value, `"curved"` for
 *   `"curved"`, undefined otherwise — undefined meaning the field is to be removed
 */
export const routingAfterReroute = (
	routing: ConnectorRouting | undefined,
): ConnectorRouting | undefined =>
	routing === undefined ? undefined : ROUTING_AFTER_REROUTE[routing];

/**
 * Whether the right-angled route a reroute lays is what the connector is drawn along afterwards,
 * so its corners and the label placement found on it are written. Not for a line that stays
 * curved (routingAfterReroute): it keeps no vertices and its label where it was, and is drawn as a
 * curve between its new ends.
 *
 * @param routing - The connector's routing before the reroute; undefined is the `orthogonal` default
 */
export const isRouterPathDrawnAfterReroute = (
	routing: ConnectorRouting | undefined,
): boolean => routingAfterReroute(routing) !== "curved";

/**
 * Whether an automatic layout writes the route it laid for a connector — its corners and the
 * label placement found on it. Not when an end stays where it is (isLayoutEndKept), since the
 * corners were laid for the end the layout chose, so the route is then left to the engine; nor
 * for a line the route is not drawn along afterwards (isRouterPathDrawnAfterReroute). The doc
 * layer's layoutObjects and the canvas's auto layout commands both decide by it.
 *
 * @param routing - The connector's routing before the layout; undefined is the `orthogonal` default
 * @param edge - The connector as the layout was given it; `hasKeptEnd` is what readLayoutEndFields answered for its ends
 */
export const isLayoutRouteWritten = (
	routing: ConnectorRouting | undefined,
	edge: Pick<LayoutGraphEdge, "hasKeptEnd">,
): boolean =>
	isRouterPathDrawnAfterReroute(routing) && edge.hasKeptEnd !== true;
