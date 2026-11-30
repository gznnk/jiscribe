/**
 * How a connector's segments are drawn. This is the **shape** of the line and nothing else — who
 * decides the path is answered by `points` (empty = the engine routes it, non-empty = the author's
 * own vertices, see ConnectorDoc), so the two are independent.
 *
 * - `orthogonal`: every segment is axis-aligned, so the line only ever bends at right angles.
 *   **Default** (used when `routing` is omitted).
 * - `straight`: segments run at any angle, from a single direct line to a polyline through the
 *   points. Specify explicitly only when right angles are not wanted.
 */
export const ConnectorRoutings = ["straight", "orthogonal"] as const;

export type ConnectorRouting = (typeof ConnectorRoutings)[number];

export const isConnectorRouting = (value: unknown): value is ConnectorRouting =>
	ConnectorRoutings.includes(value as ConnectorRouting);

/**
 * Interprets the routing default. When `routing` is omitted (undefined) it is
 * treated as `orthogonal`; routing is straight only when explicitly `"straight"`.
 */
export const isOrthogonalRouting = (
	routing: ConnectorRouting | undefined,
): boolean => routing !== "straight";
