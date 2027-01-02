import { describe, expect, it } from "vitest";

import { calcCubicBezierArcLengths } from "../calcCubicBezierArcLengths";
import { calcCubicBezierPointAtArcLength } from "../calcCubicBezierPointAtArcLength";
import { calcCubicBezierPointAtArcLengthFromEnd } from "../calcCubicBezierPointAtArcLengthFromEnd";
import { calcCubicBezierTAtArcLength } from "../calcCubicBezierTAtArcLength";
import { calcCubicBezierTAtArcLengthFromEnd } from "../calcCubicBezierTAtArcLengthFromEnd";
import { sliceCubicBezier } from "../sliceCubicBezier";

/** A straight 100-long curve along x, its control points evenly spread, so t runs at a constant speed. */
const straightCurve = {
	p0: { x: 0, y: 0 },
	control1: { x: 100 / 3, y: 0 },
	control2: { x: 200 / 3, y: 0 },
	p3: { x: 100, y: 0 },
};

/** Leaves (0,0) heading down and arrives at (100,0) heading right. */
const bentCurve = {
	p0: { x: 0, y: 0 },
	control1: { x: 0, y: 80 },
	control2: { x: 40, y: 0 },
	p3: { x: 100, y: 0 },
};

describe("calcCubicBezierPointAtArcLength", () => {
	it("gives the point a distance along the curve from its start", () => {
		const point = calcCubicBezierPointAtArcLength(straightCurve, 30, 4);
		expect(point.x).toBeCloseTo(30, 9);
		expect(point.y).toBeCloseTo(0, 9);
	});

	it("gives a point on the curve itself, the distance from the start away along it", () => {
		const point = calcCubicBezierPointAtArcLength(bentCurve, 20, 16);
		const { lengths } = calcCubicBezierArcLengths(bentCurve, 16);
		const t = calcCubicBezierTAtArcLength(lengths, 20);
		expect(point).toEqual(sliceCubicBezier(bentCurve, t, t).p0);
		// The curve leaves downwards, so the point lies below the start.
		expect(point.y).toBeGreaterThan(15);
	});

	it("gives a fresh copy of the start for 0, a negative distance and NaN", () => {
		for (const distance of [0, -5, Number.NaN]) {
			const point = calcCubicBezierPointAtArcLength(bentCurve, distance, 16);
			expect(point).toEqual(bentCurve.p0);
			expect(point).not.toBe(bentCurve.p0);
		}
	});

	it("gives a fresh copy of the end for the whole length or more, and for any distance over no steps", () => {
		for (const [distance, lengthSteps] of [
			[100, 4],
			[1000, 4],
			[1, 0],
		]) {
			const point = calcCubicBezierPointAtArcLength(
				straightCurve,
				distance,
				lengthSteps,
			);
			expect(point).toEqual(straightCurve.p3);
			expect(point).not.toBe(straightCurve.p3);
		}
	});
});

describe("calcCubicBezierPointAtArcLengthFromEnd", () => {
	it("gives the point a distance back along the curve from its end", () => {
		const point = calcCubicBezierPointAtArcLengthFromEnd(straightCurve, 30, 4);
		expect(point.x).toBeCloseTo(70, 9);
		expect(point.y).toBeCloseTo(0, 9);
	});

	it("lands on the t a cut made the same distance from the end lands on", () => {
		const point = calcCubicBezierPointAtArcLengthFromEnd(bentCurve, 20, 16);
		const { lengths } = calcCubicBezierArcLengths(bentCurve, 16);
		const cut = sliceCubicBezier(
			bentCurve,
			0,
			calcCubicBezierTAtArcLengthFromEnd(lengths, 20),
		);
		expect(point).toEqual(cut.p3);
	});

	it("gives a fresh copy of the end for 0, a negative distance and NaN", () => {
		for (const distance of [0, -5, Number.NaN]) {
			const point = calcCubicBezierPointAtArcLengthFromEnd(
				bentCurve,
				distance,
				16,
			);
			expect(point).toEqual(bentCurve.p3);
			expect(point).not.toBe(bentCurve.p3);
		}
	});

	it("gives a fresh copy of the start for the whole length or more, and for any distance over no steps", () => {
		for (const [distance, lengthSteps] of [
			[100, 4],
			[1000, 4],
			[1, 0],
		]) {
			const point = calcCubicBezierPointAtArcLengthFromEnd(
				straightCurve,
				distance,
				lengthSteps,
			);
			expect(point).toEqual(straightCurve.p0);
			expect(point).not.toBe(straightCurve.p0);
		}
	});
});
