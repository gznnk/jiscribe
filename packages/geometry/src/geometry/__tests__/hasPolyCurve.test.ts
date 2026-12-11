import { describe, expect, it } from "vitest";

import { calcPolySegmentBezier } from "../calcPolySegmentBezier";
import { hasPolyCurve } from "../hasPolyCurve";
import { isCurvedPolySegment } from "../isCurvedPolySegment";

describe("isCurvedPolySegment", () => {
	it("reads the leaving vertex's handleOut and the arriving vertex's handleIn only", () => {
		expect(
			isCurvedPolySegment(
				{ x: 0, y: 0, handleOut: { x: 1, y: 0 } },
				{ x: 9, y: 0 },
			),
		).toBe(true);
		expect(
			isCurvedPolySegment(
				{ x: 0, y: 0 },
				{ x: 9, y: 0, handleIn: { x: 0, y: -1 } },
			),
		).toBe(true);
		expect(
			isCurvedPolySegment(
				{ x: 0, y: 0, handleIn: { x: 5, y: 5 } },
				{ x: 9, y: 0, handleOut: { x: 5, y: 5 } },
			),
		).toBe(false);
	});

	it("treats a zero offset, -0 included, as straight", () => {
		expect(
			isCurvedPolySegment(
				{ x: 0, y: 0, handleOut: { x: 0, y: -0 } },
				{ x: 9, y: 0, handleIn: { x: -0, y: 0 } },
			),
		).toBe(false);
	});

	it("counts a NaN offset as a curve", () => {
		expect(
			isCurvedPolySegment(
				{ x: 0, y: 0, handleOut: { x: Number.NaN, y: 0 } },
				{ x: 9, y: 0 },
			),
		).toBe(true);
	});
});

describe("hasPolyCurve", () => {
	it("answers false for fewer than two vertices", () => {
		expect(hasPolyCurve([], true)).toBe(false);
		expect(
			hasPolyCurve(
				[{ x: 0, y: 0, handleIn: { x: 4, y: 4 }, handleOut: { x: 4, y: 4 } }],
				true,
			),
		).toBe(false);
	});

	it("ignores an open line's first handleIn and last handleOut", () => {
		const vertices = [
			{ x: 0, y: 0, handleIn: { x: 4, y: 4 } },
			{ x: 10, y: 0, handleOut: { x: 4, y: 4 } },
		];
		expect(hasPolyCurve(vertices, false)).toBe(false);
		// Closed, the same two handles bend the segment from the last back to the first.
		expect(hasPolyCurve(vertices, true)).toBe(true);
	});

	it("finds a curve on an inner segment", () => {
		expect(
			hasPolyCurve(
				[
					{ x: 0, y: 0 },
					{ x: 10, y: 0, handleOut: { x: 0, y: 3 } },
					{ x: 20, y: 0 },
				],
				false,
			),
		).toBe(true);
	});
});

describe("calcPolySegmentBezier", () => {
	it("puts the control points at the vertices offset by their handles", () => {
		expect(
			calcPolySegmentBezier(
				{ x: 0, y: 0, handleIn: { x: 9, y: 9 }, handleOut: { x: 30, y: 0 } },
				{ x: 100, y: 80, handleIn: { x: 0, y: -30 } },
			),
		).toEqual({
			p0: { x: 0, y: 0 },
			control1: { x: 30, y: 0 },
			control2: { x: 100, y: 50 },
			p3: { x: 100, y: 80 },
		});
	});

	it("puts a missing handle's control point on its vertex", () => {
		expect(calcPolySegmentBezier({ x: 1, y: 2 }, { x: 3, y: 4 })).toEqual({
			p0: { x: 1, y: 2 },
			control1: { x: 1, y: 2 },
			control2: { x: 3, y: 4 },
			p3: { x: 3, y: 4 },
		});
	});
});
