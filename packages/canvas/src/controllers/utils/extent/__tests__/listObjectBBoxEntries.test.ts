import type { BoundingBox } from "@jiscribe/geometry";
import { describe, expect, it } from "vitest";

import { listObjectBBoxEntries } from "../listObjectBBoxEntries";

const box = (left: number): BoundingBox => ({
	left,
	top: 0,
	right: left + 10,
	bottom: 10,
});

describe("listObjectBBoxEntries", () => {
	it("lists every box in Object.keys order, integer-like ids first", () => {
		const bboxes = { b: box(0), "10": box(20), a: box(40), "2": box(60) };

		expect(listObjectBBoxEntries(bboxes)).toEqual([
			{ id: "2", bbox: box(60) },
			{ id: "10", bbox: box(20) },
			{ id: "b", bbox: box(0) },
			{ id: "a", bbox: box(40) },
		]);
	});

	it("returns [] for an empty map", () => {
		expect(listObjectBBoxEntries({})).toEqual([]);
	});
});
