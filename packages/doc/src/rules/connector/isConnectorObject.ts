import type { ObjectRecord } from "../../model/objects/base/ObjectRecord";
import { ConnectorFeatures } from "../../model/objects/connector/ConnectorDoc";

/**
 * True for a connector, whose `points` are the route's waypoints rather than its own
 * shape and whose endpoints follow the objects it joins.
 */
export const isConnectorObject = (object: ObjectRecord): boolean =>
	object.type === ConnectorFeatures.type;
