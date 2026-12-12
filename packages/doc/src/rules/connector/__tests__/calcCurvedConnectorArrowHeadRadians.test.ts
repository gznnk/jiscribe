import {
	calcCubicBezierPointAtArcLength,
	calcCubicBezierPointAtArcLengthFromEnd,
	type CubicBezier,
	type Point,
} from "@jiscribe/geometry";
import { describe, expect, it } from "vitest";

import {
	calcArrowHeadRadians,
	resolveArrowHeadPath,
} from "../../arrow/arrowHeadAim";
import { calcCurvedConnectorArrowHeadRadians } from "../calcCurvedConnectorArrowHeadRadians";
import {
	CURVED_CONNECTOR_SPAN_SUBDIVISIONS,
	calcCurvedConnectorSpans,
	flattenCurvedConnectorSpans,
} from "../calcCurvedConnectorSpans";

/** The path the canvas aims and draws a curved connector's heads by. */
const headPathOf = (spans: readonly CubicBezier[]): Point[] =>
	resolveArrowHeadPath(flattenCurvedConnectorSpans(spans).flat()) as Point[];

const radiansFrom = (aimPoint: Point, tip: Point): number =>
	Math.atan2(tip.y - aimPoint.y, tip.x - aimPoint.x);

// Leaves (0,0) to the right, drops to (90,40) and turns tightly up into
// (100,0), arriving from the left.
const hookedSpans = calcCurvedConnectorSpans(
	[
		{ x: 0, y: 0 },
		{ x: 90, y: 40 },
		{ x: 100, y: 0 },
	],
	{ x: 1, y: 0 },
	{ x: -1, y: 0 },
);
const hookedPath = headPathOf(hookedSpans);

describe("calcCurvedConnectorArrowHeadRadians", () => {
	it("aims each head from the point its length back along its end span to the tip", () => {
		const { startRadians, endRadians } = calcCurvedConnectorArrowHeadRadians(
			hookedPath,
			hookedSpans,
			{ start: 12, end: 20 },
		);
		expect(startRadians).toBeCloseTo(
			radiansFrom(
				calcCubicBezierPointAtArcLength(
					hookedSpans[0],
					12,
					CURVED_CONNECTOR_SPAN_SUBDIVISIONS,
				),
				{ x: 0, y: 0 },
			),
			9,
		);
		expect(endRadians).toBeCloseTo(
			radiansFrom(
				calcCubicBezierPointAtArcLengthFromEnd(
					hookedSpans[1],
					20,
					CURVED_CONNECTOR_SPAN_SUBDIVISIONS,
				),
				{ x: 100, y: 0 },
			),
			9,
		);
		// The curve comes up into the end, so the head leans up from the tangent's +x.
		const tangent = calcArrowHeadRadians(hookedPath);
		expect(tangent.endRadians).toBeGreaterThan(-0.3);
		expect(endRadians).toBeLessThan(tangent.endRadians - 0.3);
	});

	it("aims a head longer than its end span from the span's other vertex", () => {
		const { endRadians } = calcCurvedConnectorArrowHeadRadians(
			hookedPath,
			hookedSpans,
			{ start: 0, end: 1000 },
		);
		expect(endRadians).toBeCloseTo(
			radiansFrom({ x: 90, y: 40 }, { x: 100, y: 0 }),
			9,
		);
	});

	it("keeps the tangent's direction at an end whose head length is 0, negative or NaN", () => {
		const tangent = calcArrowHeadRadians(hookedPath);
		for (const length of [0, -5, Number.NaN]) {
			expect(
				calcCurvedConnectorArrowHeadRadians(hookedPath, hookedSpans, {
					start: length,
					end: length,
				}),
			).toEqual(tangent);
		}
	});

	it("keeps the tangent's direction where there is no span to measure along", () => {
		expect(
			calcCurvedConnectorArrowHeadRadians(hookedPath, [], {
				start: 12,
				end: 12,
			}),
		).toEqual(calcArrowHeadRadians(hookedPath));
	});

	it("passes over an end span of no length, aiming along the one before it", () => {
		// A stale vertex on the target, which the head path collapses.
		const spans = calcCurvedConnectorSpans(
			[
				{ x: 0, y: 0 },
				{ x: 90, y: 40 },
				{ x: 100, y: 0 },
				{ x: 100, y: 0 },
			],
			{ x: 1, y: 0 },
			{ x: -1, y: 0 },
		);
		const path = headPathOf(spans);
		const tip = path[path.length - 1];
		expect(tip).toEqual({ x: 100, y: 0 });
		const { endRadians } = calcCurvedConnectorArrowHeadRadians(path, spans, {
			start: 0,
			end: 20,
		});
		expect(endRadians).toBeCloseTo(
			radiansFrom(
				calcCubicBezierPointAtArcLengthFromEnd(
					spans[1],
					20,
					CURVED_CONNECTOR_SPAN_SUBDIVISIONS,
				),
				tip,
			),
			9,
		);
	});

	it("keeps the tangent's direction at an end span under 0.5px long whose control polygon is longer", () => {
		// The end span runs under 0.3px, its control points reaching out past both ends.
		const spans: CubicBezier[] = [
			{
				p0: { x: 0, y: 0 },
				control1: { x: 40, y: 0 },
				control2: { x: 99.8, y: 40 },
				p3: { x: 99.8, y: 0 },
			},
			{
				p0: { x: 99.8, y: 0 },
				control1: { x: 100.1, y: 0 },
				control2: { x: 99.7, y: 0 },
				p3: { x: 100, y: 0 },
			},
		];
		const path = headPathOf(spans);
		expect(path[path.length - 1]).toEqual({ x: 99.8, y: 0 });
		expect(
			calcCurvedConnectorArrowHeadRadians(path, spans, { start: 0, end: 20 })
				.endRadians,
		).toBe(calcArrowHeadRadians(path).endRadians);
	});

	it("keeps the tangent's direction where the point found lies on the tip", () => {
		// A closed loop: its one span leaves and comes back to (0,0).
		const loop: CubicBezier = {
			p0: { x: 0, y: 0 },
			control1: { x: 60, y: 0 },
			control2: { x: 0, y: 60 },
			p3: { x: 0, y: 0 },
		};
		const path = headPathOf([loop]);
		expect(
			calcCurvedConnectorArrowHeadRadians(path, [loop], {
				start: 0,
				end: 1000,
			}).endRadians,
		).toBe(calcArrowHeadRadians(path).endRadians);
	});
});
