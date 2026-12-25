// How long the viewer puts a save off while a person goes on editing.

import { describe, expect, it } from "vitest";

import { calcSaveDelay } from "../viewer/saveDelay";

describe("calcSaveDelay", () => {
	it("waits half a second for the next edit", () => {
		expect(calcSaveDelay(1_000, 1_000)).toBe(500);
		expect(calcSaveDelay(1_000, 3_500)).toBe(500);
	});

	it("goes out three seconds after the first edit at the latest", () => {
		expect(calcSaveDelay(1_000, 3_800)).toBe(200);
		expect(calcSaveDelay(1_000, 4_000)).toBe(0);
	});

	it("is not negative when the page was stalled past that", () => {
		expect(calcSaveDelay(1_000, 9_000)).toBe(0);
	});
});
