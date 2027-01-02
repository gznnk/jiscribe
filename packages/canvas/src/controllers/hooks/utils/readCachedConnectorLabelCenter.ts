import type { Point } from "@jiscribe/geometry";

import type { ConnectorState } from "../../../states/objects/connector/ConnectorState";

/** The center each connector's label was last given. Weak, so an entry lives as long as the connector state. */
const labelCenterByConnector = new WeakMap<ConnectorState, Point>();

/**
 * The center a connector's label was last given, which is what an off-screen
 * connector answers mid-drag, a drag leaving its state as it is.
 *
 * The last center stands for the connector state alone: an owner moved since does
 * not make it miss, so what comes back can be out of date. That holds for its one
 * reader because every pass outside a drag works each center out again and
 * overwrites it (resolveLabelBackdrops).
 *
 * @param connector - The connector, whose identity is the cache key
 * @returns The center in world coordinates; undefined for a connector state none was written for
 */
export const readCachedConnectorLabelCenter = (
	connector: ConnectorState,
): Point | undefined => labelCenterByConnector.get(connector);

/**
 * Keeps the center just worked out for a connector's label, over the last one.
 *
 * @param connector - The connector readCachedConnectorLabelCenter will be asked about
 * @param center - The center in world coordinates
 */
export const writeConnectorLabelCenterCache = (
	connector: ConnectorState,
	center: Point,
): void => {
	labelCenterByConnector.set(connector, center);
};
