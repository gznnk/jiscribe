import { describe, expect, it } from "vitest";

import { solveSeparation } from "../solveSeparation";

const free = { isFixed: false, low: -Infinity, high: Infinity };

describe("solveSeparation", () => {
	it("finds the least-squares positions where merging along violated pairs alone does not", () => {
		// Merging puts all three in one block; the pair 0 → 1 then holds 1 back.
		const solved = solveSeparation(
			[
				{ ...free, desired: 24 },
				{ ...free, desired: 36 },
				{ ...free, desired: 12 },
			],
			[
				{ left: 0, right: 1, gap: 16 },
				{ left: 0, right: 2, gap: 12 },
			],
		);

		expect(solved.map((position) => Math.round(position * 1e6) / 1e6)).toEqual([
			12, 36, 24,
		]);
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
});
