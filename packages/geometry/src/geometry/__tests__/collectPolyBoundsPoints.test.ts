import { describe, expect, it } from "vitest";

import { POLY_BOUNDS_TOLERANCE } from "../../constants/POLY_BOUNDS_TOLERANCE";
import type { PolyVertex } from "../../types/PolyVertex";
import { calcPolyBoundingBox } from "../calcPolyBoundingBox";
import { collectPolyBoundsPoints } from "../collectPolyBoundsPoints";

describe("collectPolyBoundsPoints", () => {
	it("hands back the vertices themselves when no segment is curved", () => {
		const vertices: PolyVertex[] = [
			{ x: 0, y: 0, handleIn: { x: 30, y: 30 } },
			{ x: 100, y: 0, handleIn: { x: 0, y: 0 }, handleOut: { x: 0, y: 0 } },
			{ x: 50, y: 80, handleOut: { x: 30, y: 30 } },
		];
		// Open: the first handleIn and the last handleOut bend nothing.
		expect(collectPolyBoundsPoints(vertices, false)).toBe(vertices);
		expect(collectPolyBoundsPoints([], true)).toEqual([]);
	});

	it("reaches a curve's bulge past its vertices, within the tolerance", () => {
		// y(t) = -180 t (1 - t), lowest at t = 0.5: -45.
		const vertices: PolyVertex[] = [
			{ x: 0, y: 0, handleOut: { x: 0, y: -60 } },
			{ x: 100, y: 0, handleIn: { x: 0, y: -60 } },
		];
		const box = calcPolyBoundingBox(collectPolyBoundsPoints(vertices, false));
		expect(box?.left).toBe(0);
		expect(box?.right).toBe(100);
		expect(box?.bottom).toBe(0);
		expect(box?.top).toBeLessThanOrEqual(-45 + POLY_BOUNDS_TOLERANCE);
		expect(box?.top).toBeGreaterThanOrEqual(-45);
	});

	it("bends a curve held by one side's handle alone", () => {
		const vertices: PolyVertex[] = [
			{ x: 0, y: 0 },
			{ x: 100, y: 0, handleIn: { x: 0, y: 60 } },
		];
		const box = calcPolyBoundingBox(collectPolyBoundsPoints(vertices, false));
		// y(t) = 180 t² (1 - t), highest at t = 2/3: 80/3.
		expect(box?.bottom).toBeGreaterThanOrEqual(80 / 3 - POLY_BOUNDS_TOLERANCE);
		expect(box?.bottom).toBeLessThanOrEqual(80 / 3);
	});

	it("counts the closing segment's bulge only for a closed shape", () => {
		const vertices: PolyVertex[] = [
			{ x: 0, y: 0, handleIn: { x: -60, y: 0 } },
			{ x: 100, y: 0 },
			{ x: 0, y: 100, handleOut: { x: -60, y: 0 } },
		];
		expect(
			calcPolyBoundingBox(collectPolyBoundsPoints(vertices, false))?.left,
		).toBe(0);
		// x(t) = -180 t (1 - t) along the closing segment, leftmost at -45.
		const closedLeft = calcPolyBoundingBox(
			collectPolyBoundsPoints(vertices, true),
		)?.left;
		expect(closedLeft).toBeLessThanOrEqual(-45 + POLY_BOUNDS_TOLERANCE);
		expect(closedLeft).toBeGreaterThanOrEqual(-45);
	});
});
