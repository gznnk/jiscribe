import type { PolyVertex } from "../types/PolyVertex";

/**
 * A vertex copied with its coordinates and the handles it holds, nothing else:
 * a vertex without handles becomes `{ x, y }` alone, and each handle a fresh
 * `{ x, y }`, so nothing is shared with `vertex`.
 *
 * @param vertex - The vertex to copy, in any coordinate system; only `x`, `y`,
 *   `handleIn` and `handleOut` are read, and a handle is copied when it is not
 *   `undefined`
 * @returns A new vertex whose handles are new objects too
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
