import {
	type Point,
	type Rect,
	calcEuclideanDistance,
	calcPolylineLength,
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
	let distance = position * calcPolylineLength(path);
	let centre = path[0];
	for (let index = 1; index < path.length; index += 1) {
		const start = path[index - 1];
		const end = path[index];
		const length = calcEuclideanDistance(start.x, start.y, end.x, end.y);
		if (length === 0) {
			continue;
		}
		const direction = {
			x: (end.x - start.x) / length,
			y: (end.y - start.y) / length,
		};
		const onSegment = Math.min(distance, length);
		centre = {
			x: start.x + direction.x * onSegment - direction.y * offset,
			y: start.y + direction.y * onSegment + direction.x * offset,
		};
		if (distance <= length) {
			break;
		}
		distance -= length;
	}
	return {
		x: centre.x - size.width / 2,
		y: centre.y - size.height / 2,
		width: size.width,
		height: size.height,
	};
};
