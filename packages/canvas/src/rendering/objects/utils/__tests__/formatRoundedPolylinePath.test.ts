import { describe, expect, it } from "vitest";

import { formatRoundedPolylinePath } from "../formatRoundedPolylinePath";

describe("formatRoundedPolylinePath", () => {
	it("draws nothing for no points", () => {
		expect(formatRoundedPolylinePath([], 8)).toBe("");
	});

	it("draws a single straight line for two points (no corner)", () => {
		expect(
			formatRoundedPolylinePath(
				[
					{ x: 0, y: 0 },
					{ x: 100, y: 0 },
				],
				8,
			),
		).toBe("M 0,0 L 100,0");
	});

	it("rounds a corner with a quadratic curve whose control point is the vertex", () => {
		expect(
			formatRoundedPolylinePath(
				[
					{ x: 0, y: 0 },
					{ x: 100, y: 0 },
					{ x: 100, y: 100 },
				],
				8,
			),
		).toBe("M 0,0 L 92,0 Q 100,0 100,8 L 100,100");
	});

	it("shrinks the rounding to half of a short neighbouring segment", () => {
		expect(
			formatRoundedPolylinePath(
				[
					{ x: 0, y: 0 },
					{ x: 100, y: 0 },
					{ x: 100, y: 6 },
					{ x: 200, y: 6 },
				],
				8,
			),
		).toBe("M 0,0 L 97,0 Q 100,0 100,3 L 100,3 Q 100,6 103,6 L 200,6");
	});

	it("leaves a vertex next to a repeated point sharp instead of producing NaN", () => {
		const path = formatRoundedPolylinePath(
			[
				{ x: 0, y: 0 },
				{ x: 100, y: 0 },
				{ x: 100, y: 0 },
				{ x: 100, y: 100 },
			],
			8,
		);
		expect(path).toBe("M 0,0 L 100,0 L 100,0 L 100,100");
		expect(path).not.toContain("NaN");
	});

	it("draws the polyline unrounded for a radius of 0", () => {
		expect(
			formatRoundedPolylinePath(
				[
					{ x: 0, y: 0 },
					{ x: 100, y: 0 },
					{ x: 100, y: 100 },
				],
				0,
			),
		).toBe("M 0,0 L 100,0 L 100,100");
	});
});
