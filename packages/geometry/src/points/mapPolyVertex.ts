import type { Point } from "../types/Point";
import type { PolyVertex } from "../types/PolyVertex";

/**
 * A vertex carried through a change of place: its position through
 * `mapPosition`, and each handle it holds through `mapOffset`. What every
 * rebuild of a poly shape's vertices goes through (a move, a scale, a turn, a
 * rounding), so the handles travel with the vertex instead of being dropped.
 *
 * Both maps are handed the input's own objects and must not write to them.
 *
 * @param vertex - The vertex to carry; left untouched as long as the maps leave
 *   their arguments so
 * @param mapPosition - Where the vertex goes: a move, scale or turn of the world
 *   point. Handed `vertex` itself, handles and all, of which only `x` / `y` are
 *   to be read; only the `x` / `y` of what it returns are taken
 * @param mapOffset - What a handle becomes, given its offset; the linear part of
 *   that same change (no translation): identity for a move, the scale factors
 *   for a scale, the turn for a turn. What it returns is stored as the handle as
 *   it is, so a map returning its argument shares that handle with `vertex`
 * @returns A fresh vertex. A handle is written only where `vertex` holds one, so
 *   a vertex without handles comes back as `{ x, y }` alone; a handle of zero
 *   offset is kept as one
 */
export const mapPolyVertex = (
	vertex: PolyVertex,
	mapPosition: (point: Point) => Point,
	mapOffset: (offset: Point) => Point,
): PolyVertex => {
	const { x, y } = mapPosition(vertex);
	const mapped: PolyVertex = { x, y };
	if (vertex.handleIn !== undefined) {
		mapped.handleIn = mapOffset(vertex.handleIn);
	}
	if (vertex.handleOut !== undefined) {
		mapped.handleOut = mapOffset(vertex.handleOut);
	}
	return mapped;
};
