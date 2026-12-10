import type { PolyVertex } from "@jiscribe/geometry";

/**
 * A vertex copied with its coordinates and the handles it holds, nothing else:
 * a vertex without handles becomes `{ x, y }` alone, and each handle a fresh
 * `{ x, y }`, so nothing is shared with `vertex`.
 */
export const copyPolyVertex = (vertex: PolyVertex): PolyVertex => {
	const copied: PolyVertex = { x: vertex.x, y: vertex.y };
	if (vertex.handleIn !== undefined) {
		copied.handleIn = { x: vertex.handleIn.x, y: vertex.handleIn.y };
	}
	if (vertex.handleOut !== undefined) {
		copied.handleOut = { x: vertex.handleOut.x, y: vertex.handleOut.y };
	}
	return copied;
};
