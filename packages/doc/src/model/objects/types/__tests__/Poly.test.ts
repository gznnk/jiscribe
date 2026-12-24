import type { Point, PolyVertex } from "@jiscribe/geometry";
import { describe, expect, expectTypeOf, it } from "vitest";

import type { ConnectorDoc } from "../../connector/ConnectorDoc";
import type { PolygonDoc } from "../../primitives/PolygonDoc";
import type { PolylineDoc } from "../../primitives/PolylineDoc";
import { isPoly } from "../Poly";
import { isRoute } from "../Route";

describe("isRoute", () => {
	it("accepts an object with a valid Point array", () => {
		expect(
			isRoute({
				points: [
					{ x: 0, y: 0 },
					{ x: 10, y: 20 },
				],
			}),
		).toBe(true);
	});

	it("accepts an empty points array (every returns true)", () => {
		expect(isRoute({ points: [] })).toBe(true);
	});

	it("rejects when the points property is absent", () => {
		expect(isRoute({})).toBe(false);
	});

	it("rejects when points is not an array", () => {
		expect(isRoute({ points: "nope" })).toBe(false);
	});

	it("rejects when an element is not a Point", () => {
		expect(isRoute({ points: [{ x: 0, y: 0 }, { x: 1 }] })).toBe(false);
		expect(isRoute({ points: [null] })).toBe(false);
	});

	it("rejects non-objects", () => {
		expect(isRoute(null)).toBe(false);
		expect(isRoute(undefined)).toBe(false);
		expect(isRoute([])).toBe(false);
	});

	it("does not look at handles, a malformed one included", () => {
		expect(isRoute({ points: [{ x: 0, y: 0, handleIn: { x: 1 } }] })).toBe(
			true,
		);
	});
});

describe("isPoly", () => {
	it("accepts vertices with finite handles, and plain points", () => {
		expect(
			isPoly({
				points: [
					{ x: 0, y: 0, handleOut: { x: 30, y: 0 } },
					{ x: 10, y: 20 },
				],
			}),
		).toBe(true);
	});

	it("accepts an empty points array", () => {
		expect(isPoly({ points: [] })).toBe(true);
	});

	it("rejects a vertex whose handle is not a point of finite numbers", () => {
		expect(isPoly({ points: [{ x: 0, y: 0, handleIn: { x: 1 } }] })).toBe(
			false,
		);
		expect(isPoly({ points: [{ x: 0, y: 0, handleOut: "x" }] })).toBe(false);
	});

	it("rejects what isRoute rejects", () => {
		expect(isPoly({ points: "none" })).toBe(false);
		expect(isPoly({ points: [{ x: 1 }] })).toBe(false);
		expect(isPoly({})).toBe(false);
		expect(isPoly(null)).toBe(false);
	});
});

describe("the Doc type of points", () => {
	it("is a vertex with handles on a poly type, a plain point on the connector", () => {
		expectTypeOf<PolygonDoc["points"]>().toEqualTypeOf<PolyVertex[]>();
		expectTypeOf<PolylineDoc["points"]>().toEqualTypeOf<PolyVertex[]>();
		expectTypeOf<NonNullable<ConnectorDoc["points"]>>().toEqualTypeOf<
			Point[]
		>();
	});
});
