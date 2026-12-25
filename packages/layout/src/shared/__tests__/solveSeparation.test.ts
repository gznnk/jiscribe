import { describe, expect, it } from "vitest";

import { solveSeparation } from "../solveSeparation";

const free = { isFixed: false, low: -Infinity, high: Infinity };

describe("solveSeparation", () => {
	/** `count` times three that merging puts in one block, where the pair 0 → 1 then holds 1 back. */
	const solveThrees = (count: number, workLimit?: number): number[][] => {
		const starts = Array.from({ length: count }, (_, index) => index * 3);
		const solved = solveSeparation(
			starts.flatMap(() =>
				[24, 36, 12].map((desired) => ({ ...free, desired })),
			),
			starts.flatMap((start) => [
				{ left: start, right: start + 1, gap: 16 },
				{ left: start, right: start + 2, gap: 12 },
			]),
			workLimit,
		).map((position) => Math.round(position * 100) / 100);
		return starts.map((start) => solved.slice(start, start + 3));
	};

	it("finds the least-squares positions where merging along violated pairs alone does not", () => {
		expect(solveThrees(1)).toEqual([[12, 36, 24]]);
	});

	it("holds a chain of thousands of positions apart", () => {
		const count = 6_000;
		const solved = solveSeparation(
			Array.from({ length: count }, () => ({ ...free, desired: 0 })),
			Array.from({ length: count - 1 }, (_, left) => ({
				left,
				right: left + 1,
				gap: 1,
			})),
		);

		// All of them want to stand at 0, so the chain stands around it.
		expect(solved[0]).toBeCloseTo(-(count - 1) / 2);
		expect(solved[count - 1]).toBeCloseTo((count - 1) / 2);
	});

	describe("once it has looked at as many constraints as it may", () => {
		it("leaves the positions it has not come to where they would stand", () => {
			// Looking at the one constraint of 1 merges 0 and 1.
			expect(solveThrees(1, 1)).toEqual([[22, 38, 12]]);
		});

		it("splits no more of the blocks it has merged", () => {
			const merged = [14.67, 30.67, 26.67];
			// Merging either three takes 6, and splitting the first the one left of 13.
			expect(solveThrees(2, 12)).toEqual([merged, merged]);
			expect(solveThrees(2, 13)).toEqual([[12, 36, 24], merged]);
		});
	});
});
