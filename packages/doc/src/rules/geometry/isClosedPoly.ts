import type { ObjectFeatures } from "../../model/objects/types/ObjectFeatures";

/**
 * Whether a poly type's outline closes, a segment running from its last vertex
 * back to its first: exactly when the type fills it (`features.fill`), as the
 * polygon does and the polyline and the connector do not. The canvas's hit test
 * reads it off the same feature. Decides whether that closing segment's handles
 * (the last `handleOut`, the first `handleIn`) bend anything.
 *
 * @param features - The type's features; only `fill` is read, so a type of
 *   another geometry answers by the same rule
 */
export const isClosedPoly = (features: ObjectFeatures): boolean =>
	features.fill === true;
