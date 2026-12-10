import { describe, expect, it } from "vitest";

import { sampleCubicBezier } from "../../points/sampleCubicBezier";
import type { Point } from "../../types/Point";
import type { PolyVertex } from "../../types/PolyVertex";
import { calcPolySegmentBezier } from "../calcPolySegmentBezier";
import { splitPolySegment } from "../splitPolySegment";

const SAMPLES = 8;

/** Points along the segment from `from` to `to`, as it is drawn. */
const sampleSegment = (
	from: PolyVertex,
	to: PolyVertex,
	segments: number,
): Point[] => {
	const curve = calcPolySegmentBezier(from, to);
	return sampleCubicBezier(
		curve.p0,
		curve.control1,
		curve.control2,
		curve.p3,
		segments,
	);
};

/** Checks the two halves trace the original segment, sample for sample. */
const expectSameOutline = (
	original: Point[],
	firstHalf: Point[],
	secondHalf: Point[],
) => {
	const traced = [...firstHalf, ...secondHalf.slice(1)];
	expect(traced).toHaveLength(original.length);
	traced.forEach((point, index) => {
		expect(point.x).toBeCloseTo(original[index].x, 9);
		expect(point.y).toBeCloseTo(original[index].y, 9);
	});
};

describe("splitPolySegment", () => {
	it("splits a curved segment at t = 0.5 without changing its outline", () => {
		const vertices: PolyVertex[] = [
			{ x: 0, y: 0, handleOut: { x: 40, y: -80 } },
			{ x: 200, y: 0, handleIn: { x: -20, y: 120 } },
		];
		const split = splitPolySegment(vertices, 0, 0.5, false);

		expect(split).toHaveLength(3);
		expectSameOutline(
			sampleSegment(vertices[0], vertices[1], SAMPLES * 2),
			sampleSegment(split[0], split[1], SAMPLES),
			sampleSegment(split[1], split[2], SAMPLES),
		);
		// The ends' handles are halved.
		expect(split[0].handleOut).toEqual({ x: 20, y: -40 });
		expect(split[2].handleIn).toEqual({ x: -10, y: 60 });
	});

	it("leaves the straight side of a one-handle segment without a key", () => {
		const vertices: PolyVertex[] = [
			{ x: 0, y: 0, handleOut: { x: 30, y: -40 } },
			{ x: 100, y: 0 },
		];
		const split = splitPolySegment(vertices, 0, 0.5, false);

		expect(split[2]).toEqual({ x: 100, y: 0 });
		expect(split[1].handleIn).toBeDefined();
		expect(split[1].handleOut).toBeDefined();
		expectSameOutline(
			sampleSegment(vertices[0], vertices[1], SAMPLES * 2),
			sampleSegment(split[0], split[1], SAMPLES),
			sampleSegment(split[1], split[2], SAMPLES),
		);
	});

	it("keeps a zero handle the end already held", () => {
		const split = splitPolySegment(
			[
				{ x: 0, y: 0, handleOut: { x: 0, y: 0 } },
				{ x: 100, y: 0, handleIn: { x: 0, y: 50 } },
			],
			0,
			0.5,
			false,
		);

		expect(split[0]).toEqual({ x: 0, y: 0, handleOut: { x: 0, y: 0 } });
	});

	it("splits a polygon's closing segment, appending the new vertex", () => {
		const vertices: PolyVertex[] = [
			{ x: 0, y: 0, handleIn: { x: -60, y: 0 } },
			{ x: 100, y: 0 },
			{ x: 100, y: 100, handleOut: { x: -60, y: 0 } },
		];
		const split = splitPolySegment(vertices, 2, 0.5, true);

		expect(split).toHaveLength(4);
		expect(split[1]).toBe(vertices[1]);
		expectSameOutline(
			sampleSegment(vertices[2], vertices[0], SAMPLES * 2),
			sampleSegment(split[2], split[3], SAMPLES),
			sampleSegment(split[3], split[0], SAMPLES),
		);
		expect(split[0].handleIn).toEqual({ x: -30, y: 0 });
		expect(split[2].handleOut).toEqual({ x: -30, y: 0 });
	});

	it("inserts a plain point on a straight segment and leaves the neighbours", () => {
		const vertices: PolyVertex[] = [
			{ x: 0, y: 0, handleIn: { x: 5, y: 5 } },
			{ x: 100, y: 40, handleIn: { x: 0, y: 0 } },
		];
		const split = splitPolySegment(vertices, 0, 0.25, false);

		expect(split).toEqual([vertices[0], { x: 25, y: 10 }, vertices[1]]);
		expect(split[0]).toBe(vertices[0]);
		expect(split[2]).toBe(vertices[1]);
	});

	it("returns the vertices themselves for an index that is not a segment", () => {
		const vertices: PolyVertex[] = [
			{ x: 0, y: 0 },
			{ x: 100, y: 0 },
			{ x: 100, y: 100 },
		];

		expect(splitPolySegment(vertices, 2, 0.5, false)).toBe(vertices);
		expect(splitPolySegment(vertices, 3, 0.5, true)).toBe(vertices);
		expect(splitPolySegment(vertices, -1, 0.5, true)).toBe(vertices);
		expect(splitPolySegment(vertices, 0.5, 0.5, true)).toBe(vertices);
		const single: PolyVertex[] = [{ x: 0, y: 0 }];
		expect(splitPolySegment(single, 0, 0.5, true)).toBe(single);
	});

	it("does not write to its input", () => {
		const vertices: PolyVertex[] = Object.freeze([
			Object.freeze({
				x: 0,
				y: 0,
				handleOut: Object.freeze({ x: 40, y: 0 }),
			}),
			Object.freeze({ x: 100, y: 0, handleIn: Object.freeze({ x: 0, y: 40 }) }),
		]) as unknown as PolyVertex[];

		expect(() => splitPolySegment(vertices, 0, 0.5, false)).not.toThrow();
	});
});
