import { describe, expect, it } from "vitest";

import { isPointsGeometry, type GeometryType } from "../GeometryType";

describe("isPointsGeometry", () => {
	it.each<[GeometryType, boolean]>([
		["poly", true],
		["route", true],
		["rect", false],
		["ellipse", false],
		["point", false],
		["none", false],
	])("answers %s with %s", (geometry, expected) => {
		expect(isPointsGeometry(geometry)).toBe(expected);
	});
});
