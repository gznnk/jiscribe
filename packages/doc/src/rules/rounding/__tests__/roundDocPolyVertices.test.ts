import { describe, expect, it } from "vitest";

import { roundDocPoints, roundDocPolyVertices } from "../roundDocNumbers";

describe("roundDocPolyVertices", () => {
	it("rounds the coordinates and each handle's offset to the coordinate precision", () => {
		expect(
			roundDocPolyVertices([
				{
					x: 1.234567,
					y: 2,
					handleIn: { x: -0.000049, y: 33.333333 },
					handleOut: { x: 1e-9, y: 0 },
				},
			]),
		).toEqual([
			{
				x: 1.2346,
				y: 2,
				handleIn: { x: -0, y: 33.3333 },
				handleOut: { x: 0, y: 0 },
			},
		]);
	});

	it("keeps a zero handle and writes none where the vertex holds none", () => {
		const rounded = roundDocPolyVertices([
			{ x: 0, y: 0, handleOut: { x: 0, y: 0 } },
			{ x: 1, y: 1 },
		]);
		expect(rounded).toEqual([
			{ x: 0, y: 0, handleOut: { x: 0, y: 0 } },
			{ x: 1, y: 1 },
		]);
		expect(Object.keys(rounded[1])).toEqual(["x", "y"]);
	});

	it("keeps -0 spelled as roundDocPoints keeps it", () => {
		const [vertex] = roundDocPolyVertices([
			{ x: -0, y: 0, handleIn: { x: -0, y: 0 } },
		]);
		const [point] = roundDocPoints([{ x: -0, y: 0 }]);
		expect(Object.is(vertex.x, point.x)).toBe(true);
		expect(Object.is(vertex.handleIn?.x, -0)).toBe(true);
	});

	it("leaves its argument untouched", () => {
		const handleIn = { x: 0.123456, y: 0 };
		const vertices = [{ x: 0, y: 0, handleIn }];
		const rounded = roundDocPolyVertices(vertices);
		expect(handleIn).toEqual({ x: 0.123456, y: 0 });
		expect(rounded[0].handleIn).not.toBe(handleIn);
	});
});
