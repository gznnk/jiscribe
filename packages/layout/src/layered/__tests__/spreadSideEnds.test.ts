import { describe, expect, it } from "vitest";

import { spreadSideEnds } from "../spreadSideEnds";

describe("spreadSideEnds", () => {
	it("leaves ends alone that are already a gap apart in heading order", () => {
		expect(
			spreadSideEnds(
				[
					{ t: 0.2, heading: 0.2 },
					{ t: 0.8, heading: 0.8 },
				],
				100,
				12,
			),
		).toEqual([0.2, 0.8]);
	});

	it("opens ends that collide, in the order they are headed", () => {
		// The second end is headed past the side's start, so it goes first even
		// though it was placed after the first one.
		expect(
			spreadSideEnds(
				[
					{ t: 0.19, heading: 0.19 },
					{ t: 0.2, heading: -1 },
				],
				100,
				12,
			),
		).toEqual([0.32, 0.2]);
	});

	it("settles a chain and pulls it back from the side's end", () => {
		const positions = spreadSideEnds(
			[
				{ t: 0.95, heading: 0.9 },
				{ t: 0.95, heading: 1.5 },
				{ t: 0.95, heading: 2 },
			],
			100,
			12,
		);
		expect(positions[0]).toBeCloseTo(0.76, 6);
		expect(positions[1]).toBeCloseTo(0.88, 6);
		expect(positions[2]).toBe(1);
	});

	it("keeps the stack inside the usable stretch it is given", () => {
		const positions = spreadSideEnds(
			[
				{ t: 0.55, heading: 0.9 },
				{ t: 0.55, heading: 1.5 },
				{ t: 0.55, heading: 2 },
			],
			100,
			12,
			{ min: 0.2, max: 0.6 },
		);
		expect(positions[0]).toBeCloseTo(0.36, 6);
		expect(positions[1]).toBeCloseTo(0.48, 6);
		expect(positions[2]).toBe(0.6);
	});

	it("piles a stack too wide for the usable stretch against its start", () => {
		const positions = spreadSideEnds(
			[
				{ t: 0.5, heading: 0 },
				{ t: 0.5, heading: 1 },
			],
			100,
			12,
			{ min: 0.45, max: 0.5 },
		);
		expect(positions).toEqual([0.45, 0.5]);
	});

	it("opens the others away from a fixed end, those clear of it left alone", () => {
		expect(
			spreadSideEnds(
				[
					{ t: 0.5, heading: 0.4 },
					{ t: 0.5, heading: 0.5, isFixed: true },
					{ t: 0.45, heading: 0.6 },
					{ t: 0.9, heading: 0.9 },
				],
				100,
				12,
			),
		).toEqual([0.38, 0.5, 0.62, 0.9]);
	});

	it("narrows the gaps on the side of a fixed end that has no room for them", () => {
		const positions = spreadSideEnds(
			[
				{ t: 0.5, heading: 0.4 },
				{ t: 0.5, heading: 0.5, isFixed: true },
				{ t: 0.5, heading: 0.6 },
				{ t: 0.5, heading: 0.7 },
			],
			100,
			12,
			{ min: 0.2, max: 0.6 },
		);
		expect(positions[0]).toBeCloseTo(0.38, 6);
		expect(positions[1]).toBe(0.5);
		expect(positions[2]).toBeCloseTo(0.55, 6);
		expect(positions[3]).toBe(0.6);
	});

	it("narrows the gaps beside a fixed end before one of the others meets the corner", () => {
		const positions = spreadSideEnds(
			[
				{ t: 0.5, heading: 0.5, isFixed: true },
				{ t: 0.9, heading: 1.5 },
				{ t: 0.9, heading: 2 },
			],
			100,
			24,
		);
		// 40 short of the outer tenth for the two, 50 up to the corner.
		expect(positions[0]).toBe(0.5);
		expect(positions[1]).toBeCloseTo(0.7, 6);
		expect(positions[2]).toBeCloseTo(0.9, 6);
	});

	it("narrows them where the stretch the ends fan out over ends, given one", () => {
		const positions = spreadSideEnds(
			[
				{ t: 0.4, heading: -1 },
				{ t: 0.5, heading: 0.5, isFixed: true },
				{ t: 0.6, heading: 2 },
			],
			100,
			24,
			{ min: 0.05, max: 1 },
			{ min: 0.3, max: 0.7 },
		);
		expect(positions[0]).toBeCloseTo(0.3, 6);
		expect(positions[1]).toBe(0.5);
		expect(positions[2]).toBeCloseTo(0.7, 6);
	});

	it("goes on toward the corner for half the gap, and no farther than that", () => {
		const positions = spreadSideEnds(
			[
				{ t: 0.1, heading: -1 },
				{ t: 0.12, heading: 0.12, isFixed: true },
				{ t: 0.88, heading: 0.88, isFixed: true },
				{ t: 0.9, heading: 1.5 },
			],
			100,
			12,
		);
		expect(positions[0]).toBeCloseTo(0.06, 6);
		expect(positions[3]).toBeCloseTo(0.94, 6);
	});

	it("leaves an end alone that stands clear of a fixed one, however near the corner", () => {
		expect(
			spreadSideEnds(
				[
					{ t: 0.06, heading: 0.06 },
					{ t: 0.5, heading: 0.5, isFixed: true },
					{ t: 0.94, heading: 0.94 },
				],
				100,
				12,
			),
		).toEqual([0.06, 0.5, 0.94]);
	});

	it("leaves what stands between two fixed ends, and opens the rest away from the two", () => {
		const positions = spreadSideEnds(
			[
				{ t: 0.4, heading: 0.1 },
				{ t: 0.4, heading: 0.4, isFixed: true },
				{ t: 0.45, heading: 0.5 },
				{ t: 0.6, heading: 0.6, isFixed: true },
				{ t: 0.6, heading: 0.9 },
			],
			100,
			12,
		);
		expect(positions).toEqual([
			expect.closeTo(0.28, 6),
			0.4,
			0.45,
			0.6,
			expect.closeTo(0.72, 6),
		]);
	});
});
