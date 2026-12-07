import { isRoundedRouting } from "../../model/objects/types/ConnectorRouting";
import type { ConnectorRouting } from "../../model/objects/types/ConnectorRouting";

/**
 * The `routing` a connector keeps once its path has been laid again at right angles (auto layout,
 * routing around shapes). Rounded corners survive the reroute; anything else falls back to the
 * `orthogonal` default.
 *
 * @param routing - The connector's routing before the reroute; undefined is the `orthogonal` default
 * @returns `"orthogonalRounded"` when `routing` was either rounded value, undefined otherwise —
 *   undefined meaning the field is to be removed
 */
export const routingAfterOrthogonalReroute = (
	routing: ConnectorRouting | undefined,
): ConnectorRouting | undefined =>
	isRoundedRouting(routing) ? "orthogonalRounded" : undefined;
