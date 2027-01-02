import { describe, expect, it } from "vitest";

import {
	collectGeometryExtentKeys,
	collectGeometryKeys,
} from "../validateGeometryFields";

describe("collectGeometryExtentKeys", () => {
	it("names a rect's width and height", () => {
		expect(collectGeometryExtentKeys("rect")).toEqual(["width", "height"]);
	});

	it("names an ellipse's radii, not its centre", () => {
		expect(collectGeometryExtentKeys("ellipse")).toEqual(["rx", "ry"]);
	});

	it("names nothing for the geometries that store no size of their own", () => {
		for (const geometry of ["none", "poly", "route", "point"] as const) {
			expect(collectGeometryExtentKeys(geometry)).toEqual([]);
		}
	});

	it("names only fields the geometry occupies", () => {
		for (const geometry of ["rect", "ellipse"] as const) {
			expect(collectGeometryKeys(geometry)).toEqual(
				expect.arrayContaining([...collectGeometryExtentKeys(geometry)]),
			);
		}
	});
});
