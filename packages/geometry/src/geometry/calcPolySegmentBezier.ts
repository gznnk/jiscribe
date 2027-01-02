import type { CubicBezier } from "../points/sliceCubicBezier";
import type { PolyVertex } from "../types/PolyVertex";

/**
 * The cubic Bézier one segment of a poly shape is drawn as: from `from`
 * through `from + from.handleOut` and `to + to.handleIn` to `to`. A handle left
 * out puts its control point on its vertex, so a straight segment comes back as
 * a cubic whose control points sit on its ends.
 *
 * @param from - The vertex the segment leaves; its `handleIn` is not read
 * @param to - The vertex the segment arrives at; its `handleOut` is not read
 * @returns Fresh points carrying only `x` / `y`, in world coordinates
 */
export const calcPolySegmentBezier = (
	from: PolyVertex,
	to: PolyVertex,
): CubicBezier => ({
	p0: { x: from.x, y: from.y },
	control1: {
		x: from.x + (from.handleOut?.x ?? 0),
		y: from.y + (from.handleOut?.y ?? 0),
	},
	control2: {
		x: to.x + (to.handleIn?.x ?? 0),
		y: to.y + (to.handleIn?.y ?? 0),
	},
	p3: { x: to.x, y: to.y },
});
