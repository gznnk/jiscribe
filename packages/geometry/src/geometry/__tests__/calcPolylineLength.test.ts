import { describe, expect, it } from "vitest";

import { calcPolylineLength } from "../calcPolylineLength";

describe("calcPolylineLength", () => {
	it("sums the segments' lengths", () => {
		expect(
			calcPolylineLength([
				{ x: 0, y: 0 },
				{ x: 3, y: 4 },
				{ x: 3, y: 10 },
			]),
		).toBe(11);
	});

	it("is 0 for fewer than two points", () => {
		expect(calcPolylineLength([])).toBe(0);
		expect(calcPolylineLength([{ x: 5, y: 5 }])).toBe(0);
	});
});
