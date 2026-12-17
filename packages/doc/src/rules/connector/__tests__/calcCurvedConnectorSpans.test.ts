import { describe, expect, it } from "vitest";

import {
	CURVED_CONNECTOR_MAX_CONTROL_DISTANCE,
	CURVED_CONNECTOR_SPAN_SUBDIVISIONS,
	calcCurvedConnectorSpans,
	flattenCurvedConnectorSpans,
} from "../calcCurvedConnectorSpans";

const expectFinite = (value: number) =>
	expect(Number.isFinite(value)).toBe(true);

describe("calcCurvedConnectorSpans", () => {
	it("pulls each control point out of its end along the end's direction by half the span", () => {
		// The right side of one shape facing the left side of another, 200 apart.
		const [span] = calcCurvedConnectorSpans(
			[
				{ x: 0, y: 0 },
				{ x: 200, y: 100 },
			],
			{ x: 1, y: 0 },
			{ x: -1, y: 0 },
		);
		const half = Math.hypot(200, 100) / 2;
		expect(span.p0).toEqual({ x: 0, y: 0 });
		expect(span.control1.x).toBeCloseTo(half, 10);
		expect(span.control1.y).toBeCloseTo(0, 10);
		expect(span.control2.x).toBeCloseTo(200 - half, 10);
		expect(span.control2.y).toBeCloseTo(100, 10);
		expect(span.p3).toEqual({ x: 200, y: 100 });
	});

	it("normalizes a direction of any length", () => {
		const [span] = calcCurvedConnectorSpans(
			[
				{ x: 0, y: 0 },
				{ x: 100, y: 0 },
			],
			{ x: 0, y: -7 },
			null,
		);
		expect(span.control1.x).toBeCloseTo(0, 10);
		expect(span.control1.y).toBeCloseTo(-50, 10);
	});

	it("caps the control distance at CURVED_CONNECTOR_MAX_CONTROL_DISTANCE", () => {
		const [span] = calcCurvedConnectorSpans(
			[
				{ x: 0, y: 0 },
				{ x: 1000, y: 0 },
			],
			{ x: 0, y: 1 },
			{ x: 0, y: 1 },
		);
		expect(span.control1).toEqual({
			x: 0,
			y: CURVED_CONNECTOR_MAX_CONTROL_DISTANCE,
		});
		expect(span.control2).toEqual({
			x: 1000,
			y: CURVED_CONNECTOR_MAX_CONTROL_DISTANCE,
		});
	});

	it("draws a straight line when neither end has a direction and there are no vertices", () => {
		const [span] = calcCurvedConnectorSpans(
			[
				{ x: 0, y: 0 },
				{ x: 60, y: 80 },
			],
			null,
			null,
		);
		const points = flattenCurvedConnectorSpans([span])[0];
		for (const point of points) {
			// Every sample lies on the line y = 4x / 3.
			expect(point.y).toBeCloseTo((point.x * 4) / 3, 10);
		}
		// Both pulled half the length along the line: they meet at its middle.
		expect(span.control1.x).toBeCloseTo(30, 10);
		expect(span.control1.y).toBeCloseTo(40, 10);
		expect(span.control2.x).toBeCloseTo(30, 10);
		expect(span.control2.y).toBeCloseTo(40, 10);
	});

	it("passes through every vertex, the inner tangent parallel to its neighbours' chord", () => {
		const vertices = [
			{ x: 0, y: 0 },
			{ x: 100, y: 50 },
			{ x: 200, y: 0 },
		];
		const spans = calcCurvedConnectorSpans(vertices, { x: 1, y: 0 }, null);
		expect(spans).toHaveLength(2);
		expect(spans[0].p3).toEqual(vertices[1]);
		expect(spans[1].p0).toEqual(vertices[1]);
		// (P2 - P0) / 6 on either side of the inner vertex.
		expect(spans[0].control2.x).toBeCloseTo(100 - 200 / 6, 10);
		expect(spans[0].control2.y).toBeCloseTo(50, 10);
		expect(spans[1].control1.x).toBeCloseTo(100 + 200 / 6, 10);
		expect(spans[1].control1.y).toBeCloseTo(50, 10);
	});

	it("collapses a span between two points at the same coordinates without NaN", () => {
		const spans = calcCurvedConnectorSpans(
			[
				{ x: 0, y: 0 },
				{ x: 50, y: 50 },
				{ x: 50, y: 50 },
				{ x: 100, y: 0 },
			],
			null,
			null,
		);
		expect(spans[1]).toEqual({
			p0: { x: 50, y: 50 },
			control1: { x: 50, y: 50 },
			control2: { x: 50, y: 50 },
			p3: { x: 50, y: 50 },
		});
		for (const points of flattenCurvedConnectorSpans(spans)) {
			for (const point of points) {
				expectFinite(point.x);
				expectFinite(point.y);
			}
		}
	});

	it("gives a zero-length line between two coincident ends without NaN", () => {
		const [span] = calcCurvedConnectorSpans(
			[
				{ x: 10, y: 10 },
				{ x: 10, y: 10 },
			],
			null,
			{ x: 1, y: 0 },
		);
		for (const point of [span.p0, span.control1, span.control2, span.p3]) {
			expect(point).toEqual({ x: 10, y: 10 });
		}
	});
});

describe("flattenCurvedConnectorSpans", () => {
	it("starts each span's list at its first vertex and ends it at the next", () => {
		const vertices = [
			{ x: 0, y: 0 },
			{ x: 100, y: 50 },
			{ x: 200, y: 0 },
		];
		const spanPoints = flattenCurvedConnectorSpans(
			calcCurvedConnectorSpans(vertices, { x: 0, y: -1 }, { x: 0, y: -1 }),
		);
		expect(spanPoints).toHaveLength(2);
		spanPoints.forEach((points, index) => {
			expect(points).toHaveLength(CURVED_CONNECTOR_SPAN_SUBDIVISIONS + 1);
			expect(points[0]).toEqual(vertices[index]);
			expect(points[points.length - 1]).toEqual(vertices[index + 1]);
		});
	});
});
