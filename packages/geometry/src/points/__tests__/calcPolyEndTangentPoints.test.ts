import { describe, expect, it } from "vitest";

import { calcPolyEndTangentPoints } from "../calcPolyEndTangentPoints";

describe("calcPolyEndTangentPoints", () => {
	it("gives the neighbouring vertices for straight end segments", () => {
		expect(
			calcPolyEndTangentPoints([
				{ x: 0, y: 0 },
				{ x: 10, y: 0 },
				{ x: 10, y: 10 },
			]),
		).toEqual({ start: { x: 10, y: 0 }, end: { x: 10, y: 0 } });
	});

	it("answers a straight end's neighbouring vertex as the element itself", () => {
		const vertices = [
			{ x: 0, y: 0 },
			{ x: 10, y: 0, handleOut: { x: 0, y: 0 } },
			{ x: 10, y: 10, handleOut: { x: 5, y: 5 } },
		];
		const tangentPoints = calcPolyEndTangentPoints(vertices);
		expect(tangentPoints.start).toBe(vertices[1]);
		expect(tangentPoints.end).toBe(vertices[1]);
	});

	it("heads toward the control point on the end's side", () => {
		expect(
			calcPolyEndTangentPoints([
				{ x: 0, y: 0, handleOut: { x: 0, y: 30 } },
				{ x: 100, y: 0, handleIn: { x: -30, y: -30 } },
			]),
		).toEqual({ start: { x: 0, y: 30 }, end: { x: 70, y: -30 } });
	});

	it("falls back to the other control point when the end's own handle is zero or missing", () => {
		expect(
			calcPolyEndTangentPoints([
				{ x: 0, y: 0, handleOut: { x: 0, y: 0 } },
				{ x: 100, y: 0, handleIn: { x: 0, y: 40 } },
			]),
		).toEqual({ start: { x: 100, y: 40 }, end: { x: 100, y: 40 } });
	});

	it("reads the first segment for the start and the last for the end", () => {
		expect(
			calcPolyEndTangentPoints([
				{ x: 0, y: 0, handleIn: { x: 5, y: 5 } },
				{ x: 10, y: 0, handleOut: { x: 0, y: 7 } },
				{ x: 20, y: 0, handleOut: { x: 5, y: 5 } },
			]),
		).toMatchObject({ start: { x: 10, y: 0 }, end: { x: 10, y: 7 } });
	});

	it("returns the other vertex when every candidate lies on the end", () => {
		expect(
			calcPolyEndTangentPoints([
				{ x: 0, y: 0 },
				{ x: 0, y: 0 },
			]),
		).toEqual({ start: { x: 0, y: 0 }, end: { x: 0, y: 0 } });
	});

	it("throws for fewer than two vertices", () => {
		expect(() => calcPolyEndTangentPoints([{ x: 0, y: 0 }])).toThrow(
			RangeError,
		);
		expect(() => calcPolyEndTangentPoints([])).toThrow(RangeError);
	});
});
