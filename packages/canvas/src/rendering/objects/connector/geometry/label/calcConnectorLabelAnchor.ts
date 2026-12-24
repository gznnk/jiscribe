import { CONNECTOR_LABEL_DEFAULTS } from "@jiscribe/doc";
import { calcPolylinePointAtRatio, type Point } from "@jiscribe/geometry";

/**
 * Computes the label anchor coordinates along a polyline (resolved connector
 * path).
 *
 * `position` is a ratio over the path length (0 = source end, 1 = target end)
 * and `offset` a signed perpendicular distance (world units), both measured as
 * `calcPolylinePointAtRatio` says. Both fall back to
 * {@link CONNECTOR_LABEL_DEFAULTS} when omitted. Storing the position as a
 * ratio keeps the label attached to the line even when the path changes on an
 * orthogonal-routing recomputation.
 *
 * @param points Resolved coordinate list in source → ...waypoints → target
 *   order (at least 2 points)
 */
export const calcConnectorLabelAnchor = (
	points: readonly Point[],
	position = CONNECTOR_LABEL_DEFAULTS.position,
	offset = CONNECTOR_LABEL_DEFAULTS.offset,
): Point | null => calcPolylinePointAtRatio(points, position, offset);
