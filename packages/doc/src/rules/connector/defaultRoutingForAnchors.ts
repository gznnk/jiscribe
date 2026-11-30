import type { ConnectorRouting } from "../../model/objects/types/ConnectorRouting";
import type { AnchorSpec } from "../../model/objects/types/EndpointRef";

/**
 * Derive the default line shape from the anchor kinds, at creation and when re-anchoring a
 * connector that has no explicit routing.
 *
 * A connectPoint carries an exit direction (its edge normal), so a right-angled path reads as
 * intended; a center has none, and a right-angled path from it falls into an arbitrary
 * orientation. This only derives a default and never constrains a routing the user set.
 *
 * @returns "straight" when either endpoint is a center, undefined when both are connectPoints
 *   so the omitted-value default of orthogonal applies
 */
export const defaultRoutingForAnchors = (
	a: AnchorSpec,
	b: AnchorSpec,
): ConnectorRouting | undefined =>
	a.kind === "center" || b.kind === "center" ? "straight" : undefined;
