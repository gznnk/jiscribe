import type { Point, PolyVertex } from "@jiscribe/geometry";
import { describe, expect, expectTypeOf, it } from "vitest";

import type { ConnectorDoc } from "../../connector/ConnectorDoc";
import type { PolygonDoc } from "../../primitives/PolygonDoc";
import type { PolylineDoc } from "../../primitives/PolylineDoc";
import { isCurvedPoly, isPoly } from "../Poly";

describe("isPoly", () => {
	it("accepts an object with a valid Point array", () => {
		expect(
			isPoly({
				points: [
					{ x: 0, y: 0 },
					{ x: 10, y: 20 },
				],
			}),
		).toBe(true);
	});

	it("accepts an empty points array (every returns true)", () => {
		expect(isPoly({ points: [] })).toBe(true);
	});

	it("rejects when the points property is absent", () => {
		expect(isPoly({})).toBe(false);
	});

	it("rejects when points is not an array", () => {
		expect(isPoly({ points: "nope" })).toBe(false);
	});

	it("rejects when an element is not a Point", () => {
		expect(isPoly({ points: [{ x: 0, y: 0 }, { x: 1 }] })).toBe(false);
		expect(isPoly({ points: [null] })).toBe(false);
	});

	it("rejects non-objects", () => {
		expect(isPoly(null)).toBe(false);
		expect(isPoly(undefined)).toBe(false);
		expect(isPoly([])).toBe(false);
	});
});

describe("isCurvedPoly", () => {
	it("accepts vertices with finite handles, and plain points", () => {
		expect(
			isCurvedPoly({
				points: [
					{ x: 0, y: 0, handleOut: { x: 30, y: 0 } },
					{ x: 10, y: 20 },
				],
			}),
		).toBe(true);
	});

	it("rejects a vertex whose handle is not a point of finite numbers", () => {
		expect(isCurvedPoly({ points: [{ x: 0, y: 0, handleIn: { x: 1 } }] })).toBe(
			false,
		);
		expect(isCurvedPoly({ points: "none" })).toBe(false);
		expect(isCurvedPoly(null)).toBe(false);
	});
});

describe("the Doc type of points", () => {
	it("is a vertex with handles on a type declaring curve, a plain point on the connector", () => {
		expectTypeOf<PolygonDoc["points"]>().toEqualTypeOf<PolyVertex[]>();
		expectTypeOf<PolylineDoc["points"]>().toEqualTypeOf<PolyVertex[]>();
		expectTypeOf<NonNullable<ConnectorDoc["points"]>>().toEqualTypeOf<
			Point[]
		>();
	});
});
