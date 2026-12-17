import type { Point } from "../types/Point";
import type { PolyVertex } from "../types/PolyVertex";

/** Whether a handle offset moves its control point off the vertex. */
const isNonZeroOffset = (offset: Point | undefined): boolean =>
	offset !== undefined && (offset.x !== 0 || offset.y !== 0);

/**
 * Whether the segment from `from` to `to` is a curve: either end holds a
 * non-zero handle on this segment's side. A handle of `{ x: 0, y: 0 }` and a
 * handle left out alike leave that side straight.
 *
 * @param from - The vertex the segment leaves; only its `handleOut` is read
 * @param to - The vertex the segment arrives at; only its `handleIn` is read
 * @returns True when either handle has a component other than 0 (`-0` counts as
 *   0, `NaN` as non-zero)
 */
export const isCurvedPolySegment = (
	from: PolyVertex,
	to: PolyVertex,
): boolean => isNonZeroOffset(from.handleOut) || isNonZeroOffset(to.handleIn);
