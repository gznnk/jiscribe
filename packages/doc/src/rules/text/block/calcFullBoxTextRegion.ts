import type { Dimensions, Rect } from "@jiscribe/geometry";

/**
 * The whole bounding box: what a shape whose outline takes nothing off its text
 * declares (`rect`, `sticky`, `markdown`).
 *
 * @param doc - The shape's untransformed box; a zero side yields a zero-sided rect rather than NaN
 * @returns The bounding box in local coordinates (shape center as origin)
 */
export const calcFullBoxTextRegion = ({ width, height }: Dimensions): Rect => ({
	x: -width / 2,
	y: -height / 2,
	width,
	height,
});
