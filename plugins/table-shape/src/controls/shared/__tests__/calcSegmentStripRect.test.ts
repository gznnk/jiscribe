import { describe, expect, it } from "vitest";

import { calcSegmentStripRect } from "../calcSegmentStripRect";

describe("calcSegmentStripRect", () => {
	it("lays a strip across a horizontal segment, half the thickness each side", () => {
		expect(
			calcSegmentStripRect({ x: 10, y: 50 }, { x: 110, y: 50 }, 8),
		).toEqual({ x: 10, y: 46, width: 100, height: 8 });
	});

	it("lays a strip along a vertical segment", () => {
		expect(calcSegmentStripRect({ x: 30, y: 20 }, { x: 30, y: 80 }, 8)).toEqual(
			{ x: 26, y: 20, width: 8, height: 60 },
		);
	});

	it("gives the same rect with the endpoints swapped", () => {
		expect(calcSegmentStripRect({ x: 30, y: 80 }, { x: 30, y: 20 }, 8)).toEqual(
			calcSegmentStripRect({ x: 30, y: 20 }, { x: 30, y: 80 }, 8),
		);
	});

	it("takes a zero-length segment as horizontal", () => {
		expect(calcSegmentStripRect({ x: 5, y: 5 }, { x: 5, y: 5 }, 4)).toEqual({
			x: 5,
			y: 3,
			width: 0,
			height: 4,
		});
	});
});
