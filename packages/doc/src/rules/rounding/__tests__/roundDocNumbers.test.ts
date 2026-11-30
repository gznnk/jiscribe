import { describe, expect, it } from "vitest";

import { isSameDocCoordinate } from "../roundDocNumbers";

describe("isSameDocCoordinate", () => {
	it("takes equal values and ones under a step apart as one place", () => {
		expect(isSameDocCoordinate(104, 104)).toBe(true);
		expect(isSameDocCoordinate(168.8205, 168.82050807568876)).toBe(true);
		// Either side of a rounding edge, where the rounded values differ.
		expect(isSameDocCoordinate(0.00004999, 0.00005001)).toBe(true);
	});

	it("tells values more than a step apart, whichever comes first", () => {
		expect(isSameDocCoordinate(104, 104.0002)).toBe(false);
		expect(isSameDocCoordinate(104.0002, 104)).toBe(false);
	});

	it("tells values one step apart wherever they sit", () => {
		// The float difference lands either side of the step: just under it at 1, just over at 104.
		expect(isSameDocCoordinate(1, 1.0001)).toBe(false);
		expect(isSameDocCoordinate(10.0001, 10)).toBe(false);
		expect(isSameDocCoordinate(104, 104.0001)).toBe(false);
		expect(isSameDocCoordinate(0.0001, 0.0002)).toBe(false);
	});

	it("compares NaN as different", () => {
		expect(isSameDocCoordinate(Number.NaN, Number.NaN)).toBe(false);
	});
});
