import type { BoundingBox } from "@jiscribe/geometry";
import { bench, describe } from "vitest";

import { listObjectBBoxEntries } from "../../../../../utils/extent/listObjectBBoxEntries";
import { collectIdsInArea } from "../collectIdsInArea";

const SIZES = [1000, 5000, 20000];
const SHAPE_SIZE = 100;
const GRID_PITCH = 150;

/** A square grid of `count` boxes that do not touch. */
function buildGridBBoxes(count: number): Record<string, BoundingBox> {
	const columnCount = Math.ceil(Math.sqrt(count));
	const bboxes: Record<string, BoundingBox> = {};
	for (let index = 0; index < count; index++) {
		const left = (index % columnCount) * GRID_PITCH;
		const top = Math.floor(index / columnCount) * GRID_PITCH;
		bboxes[`obj${index}`] = {
			left,
			top,
			right: left + SHAPE_SIZE,
			bottom: top + SHAPE_SIZE,
		};
	}
	return bboxes;
}

describe("collectIdsInArea: grid of boxes, a marquee around about 1% of them", () => {
	for (const size of SIZES) {
		const bboxEntries = listObjectBBoxEntries(buildGridBBoxes(size));
		// A block of enclosedPerSide × enclosedPerSide boxes, away from the grid's edges.
		const enclosedPerSide = Math.round(Math.sqrt(size / 100));
		const areaMin = 5 * GRID_PITCH - 10;
		const areaMax = areaMin + enclosedPerSide * GRID_PITCH;
		const collect = () =>
			collectIdsInArea(bboxEntries, areaMin, areaMin, areaMax, areaMax);
		if (collect().length !== enclosedPerSide ** 2) {
			throw new Error(`expected ${enclosedPerSide ** 2} boxes in the marquee`);
		}
		bench(`${size} boxes`, () => {
			collect();
		});
	}
});
