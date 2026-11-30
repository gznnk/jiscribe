import { describe, expect, it } from "vitest";

import {
	PolylineFeatures,
	POLYLINE_DOC_DEFAULTS,
} from "../../../model/objects/primitives/polyline/PolylineDoc";
import {
	RectFeatures,
	RECT_DOC_DEFAULTS,
} from "../../../model/objects/primitives/rect/RectDoc";
import { AUTO_COLOR } from "../../../model/objects/utils/autoColor";
import { extractShapeStyleDefaults } from "../extractShapeStyleDefaults";

const styleless = {
	...RectFeatures,
	stroke: false,
	fill: false,
	radius: false,
} as const;

describe("extractShapeStyleDefaults", () => {
	it("takes every enabled group from a type whose features enable them", () => {
		expect(extractShapeStyleDefaults(RectFeatures, RECT_DOC_DEFAULTS)).toEqual({
			stroke: AUTO_COLOR,
			strokeWidth: 2,
			fill: "transparent",
			rx: 0,
		});
	});

	it("leaves the fill out for a stroke-only type that states one", () => {
		const defaults = extractShapeStyleDefaults(PolylineFeatures, {
			...POLYLINE_DOC_DEFAULTS,
			fill: "#ff0000",
		});
		expect(defaults).toEqual({ stroke: AUTO_COLOR, strokeWidth: 2 });
		expect(defaults).not.toHaveProperty("fill");
	});

	it("takes the arrowheads from a type whose features enable them", () => {
		expect(
			extractShapeStyleDefaults(PolylineFeatures, {
				...POLYLINE_DOC_DEFAULTS,
				startArrow: "None",
				endArrow: "FilledTriangle",
			}),
		).toEqual({
			stroke: AUTO_COLOR,
			strokeWidth: 2,
			startArrow: "None",
			endArrow: "FilledTriangle",
		});
	});

	// An ellipse's `rx` is a radius of the shape itself rather than a rounded
	// corner, and `features.radius` is what tells the two apart.
	it("leaves rx out for a type that states one without declaring the radius", () => {
		expect(
			extractShapeStyleDefaults(
				{ ...RectFeatures, radius: false },
				{ ...RECT_DOC_DEFAULTS, rx: 32 },
			),
		).not.toHaveProperty("rx");
	});

	it("returns undefined for a type enabling no group at all", () => {
		expect(
			extractShapeStyleDefaults(styleless, RECT_DOC_DEFAULTS),
		).toBeUndefined();
	});

	it("returns undefined for a type that declares no defaults at all", () => {
		expect(extractShapeStyleDefaults(RectFeatures, undefined)).toBeUndefined();
	});

	it("returns undefined when the defaults set no style field", () => {
		expect(
			extractShapeStyleDefaults(RectFeatures, { type: "rect", x: 0, y: 0 }),
		).toBeUndefined();
	});
});
