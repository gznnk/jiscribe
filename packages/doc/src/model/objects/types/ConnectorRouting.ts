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
 *
 * Rounding changes only how the corners are drawn: the path, its vertices and what `points` means
 * are those of the value without it.
 */
export const ConnectorRoutings = [
	"straight",
	"straightRounded",
	"orthogonal",
	"orthogonalRounded",
] as const;

export type ConnectorRouting = (typeof ConnectorRoutings)[number];

export const isConnectorRouting = (value: unknown): value is ConnectorRouting =>
	ConnectorRoutings.includes(value as ConnectorRouting);

/**
 * Whether the routing lays its segments at right angles, rounded or not.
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
 * Whether the routing draws its corners rounded.
 *
 * @param routing - The stored field; undefined (the `orthogonal` default) is not rounded
 * @returns True for `"straightRounded"` and `"orthogonalRounded"`
 */
export const isRoundedRouting = (
	routing: ConnectorRouting | undefined,
): boolean => routing === "straightRounded" || routing === "orthogonalRounded";
