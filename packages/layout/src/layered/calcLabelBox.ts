import {
	type Point,
	type Rect,
	calcPolylinePointAtRatio,
} from "@jiscribe/geometry";

import type { LabelPlacement } from "../shared/labelClearances";

/**
 * The box a label covers once it is placed on its route: what calcLabelPosition's
 * answer comes to.
 *
 * @param path - The whole route, both its ends included; two points or more
 * @param size - The label box's size in px
 */
export const calcLabelBox = (
	path: readonly Point[],
	{ position, offset }: LabelPlacement,
	size: { width: number; height: number },
): Rect => {
	const centre = calcPolylinePointAtRatio(path, position, offset) as Point;
	return {
		x: centre.x - size.width / 2,
		y: centre.y - size.height / 2,
		width: size.width,
		height: size.height,
	};
};
