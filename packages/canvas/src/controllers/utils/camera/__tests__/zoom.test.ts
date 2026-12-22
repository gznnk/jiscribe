import { describe, expect, it } from "vitest";

import {
	OUTSIDE_ZOOM_RANGE,
	roundZoom,
	stepZoomIn,
	stepZoomOut,
	ZOOM,
	ZOOM_STOPS,
	type ZoomRange,
} from "../zoom";

const insideRange = (scale: number): ZoomRange => ({
	min: ZOOM.MIN * scale,
	max: ZOOM.MAX,
	scale,
});

describe("zoom", () => {
	it("rounds to four decimals outside", () => {
		expect(roundZoom(0.123456, OUTSIDE_ZOOM_RANGE)).toBe(0.1235);
	});

	it.each([1, 0.3, 0.07, 0.0007])(
		"keeps both ends of the range exact at scale %d",
		(scale) => {
			const range = insideRange(scale);
			expect(roundZoom(range.min, range)).toBe(range.min);
			expect(roundZoom(range.max, range)).toBe(range.max);
		},
	);

	it("rounds no zoom past the end it is next to", () => {
		// 10 / 0.0007 rounds up, to 14285.7143.
		const range = insideRange(0.0007);
		expect(roundZoom(ZOOM.MAX - 1e-9, range)).toBeLessThanOrEqual(ZOOM.MAX);
	});

	it("holds every stop as it is outside", () => {
		for (const stop of ZOOM_STOPS) {
			expect(roundZoom(stop, OUTSIDE_ZOOM_RANGE)).toBe(stop);
		}
	});

	it("never steps out of the range between two stops", () => {
		// 0.1 x 0.9 lies below the lowest stop; 0.1 x 1 is one.
		expect(stepZoomOut(0.1, insideRange(0.9))).toBe(ZOOM.MIN * 0.9);
		expect(stepZoomOut(0.1, OUTSIDE_ZOOM_RANGE)).toBe(ZOOM.MIN);
		expect(stepZoomIn(ZOOM.MAX, insideRange(0.9))).toBe(ZOOM.MAX);
	});
});
