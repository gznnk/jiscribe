import type { Point } from "../types/Point";
import type { PolyVertex } from "../types/PolyVertex";

/**
 * A vertex carried through a change of place: its position through
 * `mapPosition`, and each handle it holds through `mapOffset`. What every
 * rebuild of a poly shape's vertices goes through (a move, a scale, a turn, a
 * rounding), so the handles travel with the vertex instead of being dropped.
 *
 * @param vertex - The vertex to carry; left untouched
 * @param mapPosition - Where the vertex goes, given its `x` / `y` alone; a move,
 *   scale or turn of the world point
 * @param mapOffset - What a handle becomes, given its offset; the linear part of
 *   that same change (no translation): identity for a move, the scale factors
 *   for a scale, the turn for a turn
 * @returns A fresh vertex. A handle is written only where `vertex` holds one, so
 *   a vertex without handles comes back as `{ x, y }` alone; a handle of zero
 *   offset is kept as one
 */
export const mapPolyVertex = (
	vertex: PolyVertex,
	mapPosition: (point: Point) => Point,
	mapOffset: (offset: Point) => Point,
): PolyVertex => {
	const { x, y } = mapPosition({ x: vertex.x, y: vertex.y });
	const mapped: PolyVertex = { x, y };
	if (vertex.handleIn !== undefined) {
		const handleIn = mapOffset({ x: vertex.handleIn.x, y: vertex.handleIn.y });
		mapped.handleIn = { x: handleIn.x, y: handleIn.y };
	}
	if (vertex.handleOut !== undefined) {
		const handleOut = mapOffset({
			x: vertex.handleOut.x,
			y: vertex.handleOut.y,
		});
		mapped.handleOut = { x: handleOut.x, y: handleOut.y };
	}
	return mapped;
};
