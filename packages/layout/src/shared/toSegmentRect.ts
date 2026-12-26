import type { Point, Rect } from "@jiscribe/geometry";

/** The box around the straight line between two points, with no width or no height where the line runs along an axis. */
export const toSegmentRect = (start: Point, end: Point): Rect => ({
	x: Math.min(start.x, end.x),
	y: Math.min(start.y, end.y),
	width: Math.abs(end.x - start.x),
	height: Math.abs(end.y - start.y),
});
