import {
	ConnectorFeatures,
	PolygonFeatures,
	PolylineFeatures,
	RectFeatures,
} from "@jiscribe/doc";
import { describe, expect, it } from "vitest";

import type { ObjectState } from "../../base/ObjectState";
import { isPolyGeometryState } from "../isPolyGeometryState";

const POINTS = [
	{ x: 0, y: 0 },
	{ x: 10, y: 0 },
	{ x: 10, y: 10 },
];

const createState = (fields: Record<string, unknown>): ObjectState =>
	({ id: "object-1", ...fields }) as ObjectState;

describe("isPolyGeometryState", () => {
	it("answers true for a polygon and a polyline", () => {
		expect(
			isPolyGeometryState(
				createState({
					type: "polygon",
					features: PolygonFeatures,
					points: POINTS,
				}),
			),
		).toBe(true);
		expect(
			isPolyGeometryState(
				createState({
					type: "polyline",
					features: PolylineFeatures,
					points: POINTS,
				}),
			),
		).toBe(true);
	});

	it("answers false for a connector, whose points are a route", () => {
		expect(
			isPolyGeometryState(
				createState({
					type: "connector",
					features: ConnectorFeatures,
					points: POINTS,
				}),
			),
		).toBe(false);
	});

	it("decides by the geometry the type declares, not by the type's name", () => {
		expect(
			isPolyGeometryState(
				createState({
					type: "connector",
					features: PolygonFeatures,
					points: POINTS,
				}),
			),
		).toBe(true);
	});

	it("answers false for a frame type", () => {
		expect(
			isPolyGeometryState(
				createState({ type: "rect", features: RectFeatures, cx: 0, cy: 0 }),
			),
		).toBe(false);
	});

	it("answers false for a state carrying no features", () => {
		expect(
			isPolyGeometryState(createState({ type: "polygon", points: POINTS })),
		).toBe(false);
	});

	it("answers false for a poly type whose points are not vertices", () => {
		expect(
			isPolyGeometryState(
				createState({
					type: "polygon",
					features: PolygonFeatures,
					points: [{ x: "0", y: 0 }],
				}),
			),
		).toBe(false);
	});

	it("answers false for undefined", () => {
		expect(isPolyGeometryState(undefined)).toBe(false);
	});
});
