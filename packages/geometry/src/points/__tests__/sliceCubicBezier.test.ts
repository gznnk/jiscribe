import { describe, expect, it } from "vitest";

import { sampleCubicBezier } from "../sampleCubicBezier";
import { sliceCubicBezier } from "../sliceCubicBezier";

const curve = {
	p0: { x: 0, y: 0 },
	control1: { x: 30, y: 90 },
	control2: { x: 80, y: -40 },
	p3: { x: 100, y: 20 },
};

describe("sliceCubicBezier", () => {
	it("traces the same path as the range it was cut from", () => {
		const sliced = sliceCubicBezier(curve, 0.2, 0.7);
		const slicedPoints = sampleCubicBezier(
			sliced.p0,
			sliced.control1,
			sliced.control2,
			sliced.p3,
			10,
		);
		const fullPoints = sampleCubicBezier(
			curve.p0,
			curve.control1,
			curve.control2,
			curve.p3,
			100,
		);
		slicedPoints.forEach((point, index) => {
			const source = fullPoints[20 + index * 5];
			expect(point.x).toBeCloseTo(source.x, 10);
			expect(point.y).toBeCloseTo(source.y, 10);
		});
	});

	it("returns the original control points for the full range", () => {
		const sliced = sliceCubicBezier(curve, 0, 1);
		expect(sliced.p0).toEqual(curve.p0);
		expect(sliced.control1).toEqual(curve.control1);
		expect(sliced.control2).toEqual(curve.control2);
		expect(sliced.p3).toEqual(curve.p3);
	});

	it("collapses to a point when both ends are the same t", () => {
		const sliced = sliceCubicBezier(curve, 0.5, 0.5);
		for (const point of [sliced.control1, sliced.control2, sliced.p3]) {
			expect(point.x).toBeCloseTo(sliced.p0.x, 10);
			expect(point.y).toBeCloseTo(sliced.p0.y, 10);
		}
	});
});
