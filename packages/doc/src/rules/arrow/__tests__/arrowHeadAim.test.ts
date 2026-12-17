import { calcPolyEndAimPoints } from "@jiscribe/geometry";
import { describe, expect, it } from "vitest";

import { calcArrowHeadRadians, resolveArrowHeadPath } from "../arrowHeadAim";

describe("resolveArrowHeadPath", () => {
	it("drops a point lying within 0.5px of an end, leaving the end a segment to aim along", () => {
		expect(
			resolveArrowHeadPath([
				{ x: 0, y: 0 },
				{ x: 0.4, y: 0 },
				{ x: 100, y: 0 },
				{ x: 100, y: 50 },
				{ x: 100, y: 50 },
			]),
		).toEqual([
			{ x: 0, y: 0 },
			{ x: 100, y: 0 },
			{ x: 100, y: 50 },
		]);
	});

	it("keeps a point just over 0.5px from the one before", () => {
		expect(
			resolveArrowHeadPath([
				{ x: 0, y: 0 },
				{ x: 0.6, y: 0 },
			]),
		).toEqual([
			{ x: 0, y: 0 },
			{ x: 0.6, y: 0 },
		]);
	});

	it("keeps a curve's handles and the ends of a short curved segment", () => {
		expect(
			resolveArrowHeadPath([
				{ x: 0, y: 0, handleOut: { x: 0, y: 30 } },
				{ x: 0.2, y: 0, handleIn: { x: 0, y: 30 } },
				{ x: 100, y: 0 },
			]),
		).toEqual([
			{ x: 0, y: 0, handleOut: { x: 0, y: 30 } },
			{ x: 0.2, y: 0, handleIn: { x: 0, y: 30 } },
			{ x: 100, y: 0 },
		]);
	});

	it("answers null when fewer than two points remain", () => {
		expect(resolveArrowHeadPath([])).toBeNull();
		expect(resolveArrowHeadPath([{ x: 10, y: 10 }])).toBeNull();
		expect(
			resolveArrowHeadPath([
				{ x: 10, y: 10 },
				{ x: 10.3, y: 10 },
				{ x: 10.3, y: 10.3 },
			]),
		).toBeNull();
	});
});

describe("calcArrowHeadRadians", () => {
	it("points each head out of a horizontal line through its end", () => {
		const { startRadians, endRadians } = calcArrowHeadRadians([
			{ x: 0, y: 0 },
			{ x: 100, y: 0 },
		]);
		expect(startRadians).toBe(Math.PI);
		expect(endRadians).toBe(0);
	});

	it("points each head out of a vertical line through its end, +y being down", () => {
		const { startRadians, endRadians } = calcArrowHeadRadians([
			{ x: 0, y: 0 },
			{ x: 0, y: 100 },
		]);
		expect(startRadians).toBe(-Math.PI / 2);
		expect(endRadians).toBe(Math.PI / 2);
	});

	it("aims along the end segments alone on a bent path", () => {
		const { startRadians, endRadians } = calcArrowHeadRadians([
			{ x: 0, y: 0 },
			{ x: 100, y: 0 },
			{ x: 100, y: 50 },
		]);
		expect(startRadians).toBe(Math.PI);
		expect(endRadians).toBe(Math.PI / 2);
	});

	it("aims a head on a curved end along the curve's tangent there", () => {
		const { startRadians, endRadians } = calcArrowHeadRadians([
			{ x: 0, y: 0, handleOut: { x: 0, y: 30 } },
			{ x: 100, y: 0, handleIn: { x: 0, y: -30 } },
		]);
		// Leaving the start downward, so its head faces up; arriving at the end
		// downward from above, so its head faces down.
		expect(startRadians).toBe(-Math.PI / 2);
		expect(endRadians).toBe(Math.PI / 2);
	});

	it("aims along the other control point where the end's own handle is zero", () => {
		const { startRadians } = calcArrowHeadRadians([
			{ x: 0, y: 0, handleOut: { x: 0, y: 0 } },
			{ x: 100, y: 0, handleIn: { x: -100, y: 100 } },
		]);
		expect(startRadians).toBe(-Math.PI / 2);
	});

	it("aims a curved end from the head's length back along the curve, given the heads' lengths", () => {
		const path = [
			{ x: 0, y: 0 },
			{ x: 100, y: 0, handleIn: { x: 0, y: -50 } },
		];
		const headLengths = { start: 0, end: 20 };
		const aimPoints = calcPolyEndAimPoints(path, 0, 20);

		const { startRadians, endRadians } = calcArrowHeadRadians(
			path,
			headLengths,
		);
		expect(endRadians).toBe(
			Math.atan2(0 - aimPoints.end.y, 100 - aimPoints.end.x),
		);
		// Not the tangent at the tip (straight down), but tilted toward the bulge.
		expect(endRadians).toBeLessThan(Math.PI / 2 - 0.1);
		expect(endRadians).toBeGreaterThan(0);
		// A length of 0 keeps the tangent: the start leaves toward the end's control point.
		expect(startRadians).toBe(calcArrowHeadRadians(path).startRadians);
	});

	it("aims as before where the heads' lengths are left out, and on straight ends whatever they are", () => {
		const curvedEnd = [
			{ x: 0, y: 0 },
			{ x: 100, y: 0, handleIn: { x: 0, y: -50 } },
		];
		expect(calcArrowHeadRadians(curvedEnd).endRadians).toBe(Math.PI / 2);
		const bent = [
			{ x: 0, y: 0 },
			{ x: 100, y: 0 },
			{ x: 100, y: 50 },
		];
		expect(calcArrowHeadRadians(bent, { start: 200, end: 200 })).toEqual(
			calcArrowHeadRadians(bent),
		);
	});

	it("throws on a path of fewer than two points", () => {
		expect(() => calcArrowHeadRadians([{ x: 0, y: 0 }])).toThrow(RangeError);
		expect(() => calcArrowHeadRadians([])).toThrow(RangeError);
	});
});
