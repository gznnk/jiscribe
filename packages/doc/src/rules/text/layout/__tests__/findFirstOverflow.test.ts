import { describe, expect, it } from "vitest";

import { findFirstOverflow } from "../findFirstOverflow";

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

/** The index a scan from `fromIndex` stops at: the first end `fits` rejects. */
const findFirstOverflowByScan = (
	ends: readonly number[],
	fromIndex: number,
	fits: (end: number) => boolean,
): number => {
	for (let index = fromIndex; index < ends.length; index += 1) {
		if (!fits(ends[index])) {
			return index;
		}
	}
	return ends.length;
};

describe("findFirstOverflow", () => {
	it("returns the index a scan stops at whenever the ends that fit are a prefix", () => {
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
				findFirstOverflow(ends, fromIndex, fits),
				JSON.stringify({ ends, fromIndex, cutIndex }),
			).toBe(findFirstOverflowByScan(ends, fromIndex, fits));
		}
	});

	it("returns ends.length for empty ends and for a start past the last one", () => {
		const fits = (): boolean => true;
		expect(findFirstOverflow([], 0, fits)).toBe(0);
		expect(findFirstOverflow([1, 2, 3], 3, () => false)).toBe(3);
		expect(findFirstOverflow([1, 2, 3], 0, fits)).toBe(3);
	});

	it("returns fromIndex when nothing from there fits", () => {
		expect(findFirstOverflow([1, 2, 3, 4], 1, () => false)).toBe(1);
	});
});
