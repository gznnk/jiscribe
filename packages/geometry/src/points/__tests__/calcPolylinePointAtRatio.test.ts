import { describe, expect, it } from "vitest";

import type { Point } from "../../types/Point";
import { calcPolylinePointAtRatio } from "../calcPolylinePointAtRatio";

describe("calcPolylinePointAtRatio", () => {
	// Right 100, down 50, left 50: 200 in all.
	const polyline: Point[] = [
		{ x: 0, y: 0 },
		{ x: 100, y: 0 },
		{ x: 100, y: 50 },
		{ x: 50, y: 50 },
	];

	it.each([
		[0, { x: 0, y: 0 }],
		[0.25, { x: 50, y: 0 }],
		[0.5, { x: 100, y: 0 }],
		[0.625, { x: 100, y: 25 }],
		[1, { x: 50, y: 50 }],
	])("measures %s of the way over the whole length", (ratio, point) => {
		expect(calcPolylinePointAtRatio(polyline, ratio)).toEqual(point);
	});

	it("brings a ratio outside 0..1 back to the nearer end", () => {
		expect(calcPolylinePointAtRatio(polyline, -1)).toEqual({ x: 0, y: 0 });
		expect(calcPolylinePointAtRatio(polyline, 2)).toEqual({ x: 50, y: 50 });
	});

	it.each([
		["below a segment running right", 0.25, { x: 50, y: 12 }],
		["left of one running down", 0.625, { x: 88, y: 25 }],
		["above one running left", 0.875, { x: 75, y: 38 }],
		["off the earlier segment at a vertex", 0.5, { x: 100, y: 12 }],
	])("sets a positive offset off %s", (_name, ratio, point) => {
		expect(calcPolylinePointAtRatio(polyline, ratio, 12)).toEqual(point);
	});

	it("sets a negative offset off the other way", () => {
		expect(calcPolylinePointAtRatio(polyline, 0.25, -12)).toEqual({
			x: 50,
			y: -12,
		});
	});

	it("passes over repeated vertices", () => {
		const repeated: Point[] = [
			{ x: 0, y: 0 },
			{ x: 100, y: 0 },
			{ x: 100, y: 0 },
			{ x: 100, y: 100 },
		];
		expect(calcPolylinePointAtRatio(repeated, 0.75, 10)).toEqual({
			x: 90,
			y: 50,
		});
	});

	it("gives the first vertex, whatever the offset, where the line has no length", () => {
		const atOneSpot: Point[] = [
			{ x: 7, y: 7 },
			{ x: 7, y: 7 },
		];
		expect(calcPolylinePointAtRatio(atOneSpot, 0.5, 10)).toEqual({
			x: 7,
			y: 7,
		});
	});

	it("copies the only vertex and gives null for none", () => {
		const vertex: Point = { x: 5, y: 6 };
		const point = calcPolylinePointAtRatio([vertex], 0.5, 10);
		expect(point).toEqual(vertex);
		expect(point).not.toBe(vertex);
		expect(calcPolylinePointAtRatio([], 0.5)).toBeNull();
	});
});
