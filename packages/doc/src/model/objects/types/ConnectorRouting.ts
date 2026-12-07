/**
 * How a connector's segments are drawn. This is the **shape** of the line and nothing else — who
 * decides the path is answered by `points` (empty = the engine routes it, non-empty = the author's
 * own vertices, see ConnectorDoc), so the two are independent.
 *
 * - `orthogonal`: every segment is axis-aligned, so the line only ever bends at right angles.
 *   **Default** (used when `routing` is omitted).
 * - `orthogonalRounded`: the same path as `orthogonal`, with its corners drawn rounded.
 * - `straight`: segments run at any angle, from a single direct line to a polyline through the
 *   points. Specify explicitly only when right angles are not wanted.
 * - `straightRounded`: the same path as `straight`, with its corners drawn rounded.
 * - `curved`: a smooth curve through the points. An end on a side or a connect point leaves and
 *   enters perpendicular to it; a center or free end heads straight for the next point. With no
 *   points, a single curve between the ends.
 *
 * Rounding changes only how the corners are drawn: the path, its vertices and what `points` means
 * are those of the value without it. `curved` treats `points` as `straight` does — the vertices
 * the line passes through — and only draws a curve through them instead of straight segments.
 */
export const ConnectorRoutings = [
	"straight",
	"straightRounded",
	"orthogonal",
	"orthogonalRounded",
	"curved",
] as const;

export type ConnectorRouting = (typeof ConnectorRoutings)[number];

export const isConnectorRouting = (value: unknown): value is ConnectorRouting =>
	ConnectorRoutings.includes(value as ConnectorRouting);

/**
 * Whether the routing lays its segments at right angles, rounded or not (`curved` does not).
 *
 * @param routing - The stored field; undefined reads as the `orthogonal` default
 * @returns True for undefined, `"orthogonal"` and `"orthogonalRounded"`
 */
export const isOrthogonalRouting = (
	routing: ConnectorRouting | undefined,
): boolean =>
	routing === undefined ||
	routing === "orthogonal" ||
	routing === "orthogonalRounded";

/**
 * Whether the routing draws its corners rounded. Answers for the field alone: a self-loop carrying
 * `"curved"` is drawn with rounded corners too (see isConnectorDrawnRounded).
 *
 * @param routing - The stored field; undefined (the `orthogonal` default) is not rounded
 * @returns True for `"straightRounded"` and `"orthogonalRounded"`; false for `"curved"`, which has no corners
 */
export const isRoundedRouting = (
	routing: ConnectorRouting | undefined,
): boolean => routing === "straightRounded" || routing === "orthogonalRounded";
