import { describe, expect, it } from "vitest";

import { calcCubicBezierArcLengths } from "../calcCubicBezierArcLengths";
import { calcCubicBezierTAtArcLength } from "../calcCubicBezierTAtArcLength";
import { calcCubicBezierTAtArcLengthFromEnd } from "../calcCubicBezierTAtArcLengthFromEnd";

/** A straight 100-long curve along x, its control points evenly spread, so t runs at a constant speed. */
const straightCurve = {
	p0: { x: 0, y: 0 },
	control1: { x: 100 / 3, y: 0 },
	control2: { x: 200 / 3, y: 0 },
	p3: { x: 100, y: 0 },
};

const bentCurve = {
	p0: { x: 0, y: 0 },
	control1: { x: 0, y: 0 },
	control2: { x: 100, y: -50 },
	p3: { x: 100, y: 0 },
};

describe("calcCubicBezierArcLengths", () => {
	it("gives a running total at each step of t, the last being the whole length", () => {
		const { lengths, total } = calcCubicBezierArcLengths(straightCurve, 4);
		expect(lengths).toHaveLength(5);
		[0, 25, 50, 75, 100].forEach((expected, index) => {
			expect(lengths[index]).toBeCloseTo(expected, 9);
		});
		expect(total).toBe(lengths[4]);
	});

	it("reads a bent curve's length from below, closer with more steps", () => {
		const coarse = calcCubicBezierArcLengths(bentCurve, 4).total;
		const fine = calcCubicBezierArcLengths(bentCurve, 32).total;
		const finest = calcCubicBezierArcLengths(bentCurve, 4096).total;
		expect(coarse).toBeLessThan(fine);
		expect(fine).toBeLessThan(finest);
		expect(finest - fine).toBeLessThan(0.1);
	});

	it("measures nothing over no steps", () => {
		expect(calcCubicBezierArcLengths(bentCurve, 0)).toEqual({
			lengths: [0],
			total: 0,
		});
	});
});

describe("calcCubicBezierTAtArcLength", () => {
	const { lengths } = calcCubicBezierArcLengths(straightCurve, 4);

	it("finds the t a distance is reached at, interpolating between the samples", () => {
		expect(calcCubicBezierTAtArcLength(lengths, 25)).toBeCloseTo(0.25, 9);
		expect(calcCubicBezierTAtArcLength(lengths, 40)).toBeCloseTo(0.4, 9);
	});

	it("gives 0 for a distance of 0 or less, and 1 for the whole length or more", () => {
		expect(calcCubicBezierTAtArcLength(lengths, 0)).toBe(0);
		expect(calcCubicBezierTAtArcLength(lengths, -5)).toBe(0);
		expect(calcCubicBezierTAtArcLength(lengths, 100)).toBeCloseTo(1, 9);
		expect(calcCubicBezierTAtArcLength(lengths, 150)).toBe(1);
		expect(calcCubicBezierTAtArcLength(lengths, Number.NaN)).toBe(1);
	});
});

describe("calcCubicBezierTAtArcLengthFromEnd", () => {
	const { lengths } = calcCubicBezierArcLengths(straightCurve, 4);

	it("finds the t a distance short of the end is reached at, read from the start", () => {
		expect(calcCubicBezierTAtArcLengthFromEnd(lengths, 25)).toBeCloseTo(
			0.75,
			9,
		);
		expect(calcCubicBezierTAtArcLengthFromEnd(lengths, 40)).toBeCloseTo(0.6, 9);
		const bent = calcCubicBezierArcLengths(bentCurve, 32);
		expect(calcCubicBezierTAtArcLengthFromEnd(bent.lengths, 20)).toBe(
			calcCubicBezierTAtArcLength(bent.lengths, bent.total - 20),
		);
	});

	it("gives 1 for a distance of 0 or less, and 0 for the whole length or more", () => {
		expect(calcCubicBezierTAtArcLengthFromEnd(lengths, 0)).toBeCloseTo(1, 9);
		expect(calcCubicBezierTAtArcLengthFromEnd(lengths, -5)).toBeCloseTo(1, 9);
		expect(calcCubicBezierTAtArcLengthFromEnd(lengths, 100)).toBe(0);
		expect(calcCubicBezierTAtArcLengthFromEnd(lengths, 150)).toBe(0);
		expect(calcCubicBezierTAtArcLengthFromEnd(lengths, Number.NaN)).toBe(1);
	});

	it("gives the first t the whole length is reached at where the last steps run no length", () => {
		expect(calcCubicBezierTAtArcLengthFromEnd([0, 10, 10, 10], 0)).toBeCloseTo(
			1 / 3,
			9,
		);
		expect(calcCubicBezierTAtArcLengthFromEnd([0, 10, 10, 10], -5)).toBeCloseTo(
			1 / 3,
			9,
		);
		expect(calcCubicBezierTAtArcLengthFromEnd([0, 0, 0], 0)).toBe(0);
		expect(calcCubicBezierTAtArcLengthFromEnd([0, 0, 0], -5)).toBe(0);
	});
});
