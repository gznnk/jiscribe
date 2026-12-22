import { describe, expect, it } from "vitest";

import { scanFirstOverflow, searchFirstOverflow } from "../findFirstOverflow";

/** Deterministic pseudo-random numbers in [0, 1) (mulberry32), so a failure replays. */
const createRandom = (seed: number): (() => number) => {
	let state = seed >>> 0;
	return () => {
		state = (state + 0x6d2b79f5) >>> 0;
		let mixed = state;
		mixed = Math.imul(mixed ^ (mixed >>> 15), mixed | 1);
		mixed ^= mixed + Math.imul(mixed ^ (mixed >>> 7), mixed | 61);
		return ((mixed ^ (mixed >>> 14)) >>> 0) / 4294967296;
	};
};

describe("searchFirstOverflow", () => {
	it("returns the index scanFirstOverflow stops at whenever the ends that fit are a prefix", () => {
		const random = createRandom(1);
		for (let caseIndex = 0; caseIndex < 20000; caseIndex += 1) {
			const length = Math.floor(random() * 70);
			const ends: number[] = [];
			let end = 0;
			for (let index = 0; index < length; index += 1) {
				end += Math.floor(random() * 3);
				ends.push(end);
			}
			const fromIndex = Math.floor(random() * (length + 1));
			// Cut anywhere from before the first end (none fits) to past the last (all fit).
			const cutIndex = Math.floor(random() * (length + 2)) - 1;
			const lastFittingEnd =
				cutIndex < 0 ? -1 : ends[Math.min(cutIndex, length - 1)];
			const fits = (candidate: number): boolean =>
				cutIndex >= length || candidate <= lastFittingEnd;

			expect(
				searchFirstOverflow(ends, fromIndex, fits),
				JSON.stringify({ ends, fromIndex, cutIndex }),
			).toBe(scanFirstOverflow(ends, fromIndex, fits));
		}
	});

	it("returns ends.length for empty ends and for a start past the last one", () => {
		const fits = (): boolean => true;
		expect(searchFirstOverflow([], 0, fits)).toBe(0);
		expect(searchFirstOverflow([1, 2, 3], 3, () => false)).toBe(3);
		expect(searchFirstOverflow([1, 2, 3], 0, fits)).toBe(3);
	});

	it("returns fromIndex when nothing from there fits", () => {
		expect(searchFirstOverflow([1, 2, 3, 4], 1, () => false)).toBe(1);
	});
});

describe("scanFirstOverflow", () => {
	it("stops at the first end rejected, even with a later one accepted", () => {
		const fits = (end: number): boolean => end !== 2;
		expect(scanFirstOverflow([1, 2, 3, 4], 0, fits)).toBe(1);
	});

	it("asks once per end it passes", () => {
		const asked: number[] = [];
		scanFirstOverflow([1, 2, 3, 4], 1, (end) => {
			asked.push(end);
			return end < 4;
		});
		expect(asked).toEqual([2, 3, 4]);
	});
});
