import { describe, expect, it } from "vitest";

import { insetCubicBezierChainEnds } from "../insetCubicBezierChainEnds";

/** A straight 100-long curve along x from `startX`, its control points evenly spread. */
const straightCurve = (startX: number, length = 100) => ({
	p0: { x: startX, y: 0 },
	control1: { x: startX + length / 3, y: 0 },
	control2: { x: startX + (length * 2) / 3, y: 0 },
	p3: { x: startX + length, y: 0 },
});

describe("insetCubicBezierChainEnds", () => {
	it("cuts each end by the distance along the curve", () => {
		const [curve] = insetCubicBezierChainEnds([straightCurve(0)], 10, 25, 16);
		expect(curve.p0.x).toBeCloseTo(10, 6);
		expect(curve.p3.x).toBeCloseTo(75, 6);
		expect(curve.p0.y).toBe(0);
	});

	it("drops an end curve shorter than the inset and takes the rest off the next", () => {
		const curves = insetCubicBezierChainEnds(
			[straightCurve(0, 5), straightCurve(5)],
			8,
			0,
			16,
		);
		expect(curves).toHaveLength(1);
		expect(curves[0].p0.x).toBeCloseTo(8, 6);
		expect(curves[0].p3.x).toBeCloseTo(105, 6);
	});

	it("scales both insets down together when they outrun the chain", () => {
		const [curve] = insetCubicBezierChainEnds([straightCurve(0)], 150, 50, 16);
		expect(curve.p0.x).toBeCloseTo(75, 6);
		expect(curve.p3.x).toBeCloseTo(75, 6);
	});

	it("leaves the point where the cuts meet across a seam rather than nothing", () => {
		const curves = insetCubicBezierChainEnds(
			[straightCurve(0), straightCurve(100)],
			300,
			100,
			16,
		);
		expect(curves).toHaveLength(1);
		expect(curves[0].p0.x).toBeCloseTo(150, 6);
		expect(curves[0].p3.x).toBeCloseTo(150, 6);
	});

	it("returns a copy of the chain when nothing is taken off", () => {
		const curves = [straightCurve(0)];
		const inset = insetCubicBezierChainEnds(curves, 0, -3, 16);
		expect(inset).toEqual(curves);
		expect(inset).not.toBe(curves);
	});
});
