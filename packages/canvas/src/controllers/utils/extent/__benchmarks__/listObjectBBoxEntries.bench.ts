import type { BoundingBox } from "@jiscribe/geometry";
import { bench, describe } from "vitest";

import { listObjectBBoxEntries } from "../listObjectBBoxEntries";

/** `count` boxes in a row, built key by key as buildObjectBBoxes builds its map. */
function buildBBoxes(count: number): Record<string, BoundingBox> {
	const bboxes: Record<string, BoundingBox> = {};
	for (let index = 0; index < count; index++) {
		const left = index * 150;
		bboxes[`obj${index}`] = { left, top: 0, right: left + 100, bottom: 100 };
	}
	return bboxes;
}

// Paid once per dragStart.
describe("listObjectBBoxEntries: every object of the document", () => {
	for (const size of [1000, 5000, 20000]) {
		const bboxes = buildBBoxes(size);
		if (listObjectBBoxEntries(bboxes).length !== size) {
			throw new Error(`expected ${size} entries`);
		}
		bench(`${size} boxes`, () => {
			listObjectBBoxEntries(bboxes);
		});
	}
});
