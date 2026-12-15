import { convertFrameToRect } from "@jiscribe/geometry";
import type { Point, Rect } from "@jiscribe/geometry";

/**
 * The rect a strip covers when laid along a horizontal or vertical segment:
 * centred on the segment, as long as it, and `thickness` across, half each side.
 *
 * @param from - One endpoint, in the coordinate space the strip is drawn in
 * @param to - The other endpoint, sharing `from`'s x (a vertical segment) or its y (a horizontal one); swapping the two changes nothing, and a zero-length segment is taken as horizontal
 * @param thickness - The strip's extent across the segment, in the same units as the endpoints
 * @returns The rect, top-left based
 */
export const calcSegmentStripRect = (
	from: Point,
	to: Point,
	thickness: number,
): Rect => {
	const isVertical = from.x === to.x && from.y !== to.y;
	const length = isVertical ? Math.abs(to.y - from.y) : Math.abs(to.x - from.x);
	return convertFrameToRect({
		cx: (from.x + to.x) / 2,
		cy: (from.y + to.y) / 2,
		width: isVertical ? thickness : length,
		height: isVertical ? length : thickness,
	});
};
