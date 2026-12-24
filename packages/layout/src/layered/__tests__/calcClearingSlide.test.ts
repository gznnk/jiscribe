import { describe, expect, it } from "vitest";

import { calcClearingSlide } from "../calcClearingSlide";

/** An end on a side 200px long, usable all along unless `usable` says otherwise. */
const endAt = (
	at: number,
	taken: readonly number[],
	usable = { min: 0, max: 200 },
) => ({ at, usable, taken });

describe("calcClearingSlide", () => {
	it("moves nothing that stands an end spacing or more from every end taken", () => {
		expect(calcClearingSlide([endAt(100, [80, 120])])).toBe(0);
	});

	it("takes the least move clear of the ends taken, toward the start of two as long", () => {
		expect(calcClearingSlide([endAt(100, [105])])).toBe(-15);
		expect(calcClearingSlide([endAt(100, [95])])).toBe(15);
		expect(calcClearingSlide([endAt(100, [100])])).toBe(-20);
	});

	it("goes past a second end taken where the first move would land beside it", () => {
		// 85 is 10 from the one at 75; the next clear spot below is 55, above it 125.
		expect(calcClearingSlide([endAt(100, [105, 75])])).toBe(25);
	});

	it("keeps to the usable stretch, and stays where that has no clear spot", () => {
		const usable = { min: 90, max: 200 };
		expect(calcClearingSlide([endAt(100, [105], usable)])).toBe(25);
		expect(calcClearingSlide([endAt(100, [105], { min: 90, max: 120 })])).toBe(
			0,
		);
	});

	it("moves several ends alike, to where each of them is clear on its own side", () => {
		// The first alone would go 15 back, right beside the end taken on the second's side.
		expect(calcClearingSlide([endAt(100, [105]), endAt(50, [30])])).toBe(25);
	});
});
