import { describe, expect, it } from "vitest";

import type { Point } from "../../types/Point";
import { mapPolyVertex } from "../mapPolyVertex";

const double = (point: Point): Point => ({ x: point.x * 2, y: point.y * 2 });
const shift = (point: Point): Point => ({ x: point.x + 100, y: point.y });

describe("mapPolyVertex", () => {
	it("maps the position and each handle by its own function", () => {
		expect(
			mapPolyVertex(
				{ x: 1, y: 2, handleIn: { x: -3, y: 0 }, handleOut: { x: 3, y: 4 } },
				shift,
				double,
			),
		).toEqual({
			x: 101,
			y: 2,
			handleIn: { x: -6, y: 0 },
			handleOut: { x: 6, y: 8 },
		});
	});

	it("writes no handle key for a vertex holding none", () => {
		const mapped = mapPolyVertex({ x: 1, y: 2 }, shift, double);
		expect(Object.keys(mapped)).toEqual(["x", "y"]);
	});

	it("keeps a zero handle and a lone handle as they were written", () => {
		expect(
			mapPolyVertex({ x: 0, y: 0, handleOut: { x: 0, y: 0 } }, shift, double),
		).toEqual({ x: 100, y: 0, handleOut: { x: 0, y: 0 } });
	});

	it("leaves the vertex untouched and shares no object with it", () => {
		const handleIn = { x: 1, y: 1 };
		const vertex = { x: 0, y: 0, handleIn };
		const mapped = mapPolyVertex(
			vertex,
			(point) => point,
			(offset) => offset,
		);
		expect(vertex).toEqual({ x: 0, y: 0, handleIn: { x: 1, y: 1 } });
		expect(mapped.handleIn).not.toBe(handleIn);
		expect(mapped).not.toBe(vertex);
	});
});
