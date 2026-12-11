import { describe, expect, it } from "vitest";

import {
	buildPolyPathSegments,
	formatPolyPathSegments,
	insetPolyPathSegmentEnds,
} from "../polyPathSegments";

describe("buildPolyPathSegments + formatPolyPathSegments", () => {
	it("draws a curved segment as C and a straight one as L", () => {
		const segments = buildPolyPathSegments(
			[
				{ x: 0, y: 0, handleOut: { x: 30, y: -40 } },
				{ x: 100, y: 0, handleIn: { x: -10, y: 0 } },
				{ x: 100, y: 50 },
			],
			false,
		);
		expect(formatPolyPathSegments(segments, false)).toBe(
			"M 0,0 C 30,-40 90,0 100,0 L 100,50",
		);
	});

	it("closes a polygon with Z, a straight closing segment drawn by the Z alone", () => {
		const vertices = [
			{ x: 0, y: 0, handleOut: { x: 30, y: -40 } },
			{ x: 100, y: 0 },
			{ x: 50, y: 80 },
		];
		expect(
			formatPolyPathSegments(buildPolyPathSegments(vertices, true), true),
		).toBe("M 0,0 C 30,-40 100,0 100,0 L 50,80 Z");
	});

	it("draws a curved closing segment as C before the Z", () => {
		const vertices = [
			{ x: 0, y: 0, handleIn: { x: -20, y: 20 } },
			{ x: 100, y: 0 },
			{ x: 50, y: 80 },
		];
		expect(
			formatPolyPathSegments(buildPolyPathSegments(vertices, true), true),
		).toBe("M 0,0 L 100,0 L 50,80 C 50,80 -20,20 0,0 Z");
	});

	it("gives nothing for fewer than two vertices", () => {
		expect(buildPolyPathSegments([{ x: 1, y: 1 }], false)).toEqual([]);
		expect(formatPolyPathSegments([], false)).toBe("");
	});
});

describe("insetPolyPathSegmentEnds", () => {
	it("cuts a curved end along the curve, leaving it on the original curve", () => {
		// A quarter-ish arc from (0,0) to (100,100) bulging toward (100,0).
		const [segment] = buildPolyPathSegments(
			[
				{ x: 0, y: 0, handleOut: { x: 55, y: 0 } },
				{ x: 100, y: 100, handleIn: { x: 0, y: -55 } },
			],
			false,
		);
		const [inset] = insetPolyPathSegmentEnds([segment], 10, 0);

		expect(inset.curved).toBe(true);
		expect(inset.curve.p3).toEqual({ x: 100, y: 100 });
		// The arc leaves (0,0) along +x, so 10 along it lands just short of x=10.
		expect(inset.curve.p0.x).toBeGreaterThan(9.5);
		expect(inset.curve.p0.x).toBeLessThan(10);
		expect(inset.curve.p0.y).toBeGreaterThan(0);
		expect(inset.curve.p0.y).toBeLessThan(1);
	});

	it("takes the whole inset off a short, sharply bent curved segment, measured along it", () => {
		const [segment] = buildPolyPathSegments(
			[
				{ x: 0, y: 0, handleOut: { x: 0, y: -60 } },
				{ x: 40, y: 0, handleIn: { x: 0, y: -60 } },
			],
			false,
		);
		const [inset] = insetPolyPathSegmentEnds([segment], 12, 12);

		const distanceFromStart = Math.hypot(inset.curve.p0.x, inset.curve.p0.y);
		const distanceFromEnd = Math.hypot(inset.curve.p3.x - 40, inset.curve.p3.y);
		// Measured along a curve that bends, so each cut lies a little short of 12 straight.
		expect(distanceFromStart).toBeGreaterThan(11);
		expect(distanceFromEnd).toBeGreaterThan(11);
	});

	it("moves a straight end along itself and leaves the segments between untouched", () => {
		const segments = buildPolyPathSegments(
			[
				{ x: 0, y: 0 },
				{ x: 100, y: 0, handleOut: { x: 0, y: 30 } },
				{ x: 100, y: 100, handleIn: { x: 0, y: -30 } },
				{ x: 0, y: 100 },
			],
			false,
		);
		const inset = insetPolyPathSegmentEnds(segments, 10, 20);

		expect(inset[0]).toEqual({
			curve: {
				p0: { x: 10, y: 0 },
				control1: { x: 10, y: 0 },
				control2: { x: 100, y: 0 },
				p3: { x: 100, y: 0 },
			},
			curved: false,
		});
		expect(inset[1]).toBe(segments[1]);
		expect(inset[2].curve.p3).toEqual({ x: 20, y: 100 });
		expect(formatPolyPathSegments(inset, false)).toBe(
			"M 10,0 L 100,0 C 100,30 100,70 100,100 L 20,100",
		);
	});
});
