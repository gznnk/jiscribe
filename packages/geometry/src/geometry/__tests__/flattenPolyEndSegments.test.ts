import { describe, expect, it } from "vitest";

import type { PolyVertex } from "../../types/PolyVertex";
import { flattenPolyEndSegments } from "../flattenPolyEndSegments";

describe("flattenPolyEndSegments", () => {
	it("copies a line whose end segments are straight", () => {
		const vertices: PolyVertex[] = [
			{ x: 0, y: 0, handleIn: { x: 9, y: 9 } },
			{ x: 10, y: 0, handleOut: { x: 0, y: 5 } },
			{ x: 20, y: 0, handleIn: { x: 0, y: 5 } },
			{ x: 30, y: 0 },
		];
		const result = flattenPolyEndSegments(vertices, 0.1);
		expect(result).toEqual(vertices);
		expect(result[1]).not.toBe(vertices[1]);
		expect(result[1].handleOut).not.toBe(vertices[1].handleOut);
	});

	it("flattens curved end segments and keeps an inner curve's handles", () => {
		const vertices: PolyVertex[] = [
			{ x: 0, y: 0, handleOut: { x: 0, y: -30 } },
			{ x: 50, y: 0, handleIn: { x: 0, y: -30 }, handleOut: { x: 0, y: 20 } },
			{ x: 100, y: 0, handleIn: { x: 0, y: 20 }, handleOut: { x: 0, y: 30 } },
			{ x: 150, y: 0 },
		];
		const result = flattenPolyEndSegments(vertices, 0.1);
		const middleStart = result.findIndex(
			(vertex) => vertex.x === 50 && vertex.y === 0,
		);
		const middleEnd = result.findIndex(
			(vertex) => vertex.x === 100 && vertex.y === 0,
		);
		expect(result[0]).toEqual({ x: 0, y: 0 });
		expect(middleStart).toBeGreaterThan(1);
		expect(result[middleStart]).toEqual({
			x: 50,
			y: 0,
			handleOut: { x: 0, y: 20 },
		});
		expect(middleEnd).toBe(middleStart + 1);
		expect(result[middleEnd]).toEqual({
			x: 100,
			y: 0,
			handleIn: { x: 0, y: 20 },
		});
		expect(result.length - 1 - middleEnd).toBeGreaterThan(1);
		expect(result[result.length - 1]).toEqual({ x: 150, y: 0 });
		expect(
			result.every(
				(vertex, index) =>
					(index === middleStart || index === middleEnd) ===
					(vertex.handleIn !== undefined || vertex.handleOut !== undefined),
			),
		).toBe(true);
	});

	it("flattens the only segment of a two-vertex curve", () => {
		const result = flattenPolyEndSegments(
			[
				{ x: 0, y: 0, handleOut: { x: 0, y: -30 } },
				{ x: 50, y: 0 },
			],
			0.1,
		);
		expect(result.length).toBeGreaterThan(2);
		expect(
			result.every(
				(vertex) =>
					vertex.handleIn === undefined && vertex.handleOut === undefined,
			),
		).toBe(true);
	});

	it("copies fewer than two vertices as they are", () => {
		expect(flattenPolyEndSegments([], 0.1)).toEqual([]);
		expect(
			flattenPolyEndSegments([{ x: 1, y: 1, handleOut: { x: 2, y: 2 } }], 0.1),
		).toEqual([{ x: 1, y: 1, handleOut: { x: 2, y: 2 } }]);
	});
});
