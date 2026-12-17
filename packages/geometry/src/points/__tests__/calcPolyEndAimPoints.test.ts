import { describe, expect, it } from "vitest";

import type { Point } from "../../types/Point";
import { calcPolyEndAimPoints } from "../calcPolyEndAimPoints";
import { calcPolyEndTangentPoints } from "../calcPolyEndTangentPoints";
import { sampleCubicBezier } from "../sampleCubicBezier";

/** A single segment from (0,0) to (100,0) that bulges above the x axis and arrives at (100,0) heading down. */
const bentSegment = [
	{ x: 0, y: 0 },
	{ x: 100, y: 0, handleIn: { x: 0, y: -50 } },
];

/** The same segment's curve, sampled finely enough to stand in for the curve itself. */
const bentSamples = sampleCubicBezier(
	{ x: 0, y: 0 },
	{ x: 0, y: 0 },
	{ x: 100, y: -50 },
	{ x: 100, y: 0 },
	10000,
);

/** How far along the finely sampled curve `point` lies from its start, and how far off the curve it is. */
const locateOnBentCurve = (
	point: Point,
): { lengthFromStart: number; offCurve: number } => {
	let nearestIndex = 0;
	let nearestDistance = Infinity;
	bentSamples.forEach((sample, index) => {
		const distance = Math.hypot(sample.x - point.x, sample.y - point.y);
		if (distance < nearestDistance) {
			nearestDistance = distance;
			nearestIndex = index;
		}
	});
	let lengthFromStart = 0;
	for (let index = 1; index <= nearestIndex; index++) {
		lengthFromStart += Math.hypot(
			bentSamples[index].x - bentSamples[index - 1].x,
			bentSamples[index].y - bentSamples[index - 1].y,
		);
	}
	return { lengthFromStart, offCurve: nearestDistance };
};

const bentLength = locateOnBentCurve({ x: 100, y: 0 }).lengthFromStart;

describe("calcPolyEndAimPoints", () => {
	it("answers the tangent points on straight end segments, whatever the distances", () => {
		const vertices = [
			{ x: 0, y: 0 },
			{ x: 10, y: 0, handleOut: { x: 5, y: 5 } },
			{ x: 30, y: 0, handleIn: { x: 0, y: 0 } },
			{ x: 30, y: 20 },
		];
		const aimPoints = calcPolyEndAimPoints(vertices, 8, 50);
		expect(aimPoints.start).toBe(vertices[1]);
		expect(aimPoints.end).toBe(vertices[2]);
	});

	it("aims a curved end from the point the distance back along the curve", () => {
		const { start, end } = calcPolyEndAimPoints(bentSegment, 10, 20);

		const startLocation = locateOnBentCurve(start);
		expect(startLocation.offCurve).toBeLessThan(0.02);
		expect(startLocation.lengthFromStart).toBeCloseTo(10, 1);
		const endLocation = locateOnBentCurve(end);
		expect(endLocation.offCurve).toBeLessThan(0.02);
		expect(bentLength - endLocation.lengthFromStart).toBeCloseTo(20, 1);
	});

	it("takes each end's distance on its own", () => {
		const both = calcPolyEndAimPoints(bentSegment, 10, 20);
		expect(calcPolyEndAimPoints(bentSegment, 10, 0).start).toEqual(both.start);
		expect(calcPolyEndAimPoints(bentSegment, 0, 20).end).toEqual(both.end);
		expect(both.start).not.toEqual(
			calcPolyEndAimPoints(bentSegment, 20, 20).start,
		);
	});

	it("aims from the segment's other vertex where the distance outruns the segment", () => {
		expect(calcPolyEndAimPoints(bentSegment, 500, 500)).toEqual({
			start: { x: 100, y: 0 },
			end: { x: 0, y: 0 },
		});
	});

	it("stays on the end segment rather than going round to the next", () => {
		const { end } = calcPolyEndAimPoints(
			[{ x: -50, y: 80 }, ...bentSegment],
			0,
			500,
		);
		expect(end).toEqual({ x: 0, y: 0 });
	});

	it("answers the tangent point for a distance of 0 or less, or NaN", () => {
		const tangentPoints = calcPolyEndTangentPoints(bentSegment);
		for (const distance of [0, -10, Number.NaN]) {
			expect(calcPolyEndAimPoints(bentSegment, distance, distance)).toEqual(
				tangentPoints,
			);
		}
	});

	it("answers the tangent point where the point found lies on the end vertex", () => {
		// A loop leaving (0,0) and coming back to it: its other vertex is the end itself.
		const loop = [
			{ x: 0, y: 0, handleOut: { x: 10, y: 0 } },
			{ x: 0, y: 0, handleIn: { x: 10, y: 0 } },
		];
		expect(calcPolyEndAimPoints(loop, 500, 500)).toEqual(
			calcPolyEndTangentPoints(loop),
		);
	});

	it("answers the tangent points on a segment of no length", () => {
		const vertices = [
			{ x: 5, y: 5 },
			{ x: 5, y: 5 },
		];
		expect(calcPolyEndAimPoints(vertices, 10, 10)).toEqual(
			calcPolyEndTangentPoints(vertices),
		);
	});

	it("throws for fewer than two vertices", () => {
		expect(() => calcPolyEndAimPoints([{ x: 0, y: 0 }], 10, 10)).toThrow(
			RangeError,
		);
		expect(() => calcPolyEndAimPoints([], 10, 10)).toThrow(RangeError);
	});
});
