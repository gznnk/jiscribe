import { calcRotatedPoint, degreesToRadians } from "@jiscribe/geometry";
import { describe, expect, it } from "vitest";

import { readCachedPolyFrame } from "../readCachedPolyFrame";

/** A 100 x 50 rectangle centered on (200, 100), turned by `rotationDeg` */
const createTurnedRectanglePoints = (rotationDeg: number) =>
	[
		{ x: 150, y: 75 },
		{ x: 250, y: 75 },
		{ x: 250, y: 125 },
		{ x: 150, y: 125 },
	].map((point) =>
		calcRotatedPoint(point.x, point.y, 200, 100, degreesToRadians(rotationDeg)),
	);

describe("readCachedPolyFrame", () => {
	it("gives the outline's axis-aligned bounding box at angle 0", () => {
		const points = [
			{ x: 10, y: 20 },
			{ x: 110, y: 20 },
			{ x: 60, y: 90 },
		];
		expect(readCachedPolyFrame({ points }, 0)).toEqual({
			cx: 60,
			cy: 55,
			width: 100,
			height: 70,
			rotation: 0,
			scaleX: 1,
			scaleY: 1,
		});
	});

	it("fits a frame turned by the angle tightly around straight sides", () => {
		const frame = readCachedPolyFrame(
			{ points: createTurnedRectanglePoints(30) },
			30,
		);
		expect(frame?.rotation).toBe(30);
		expect(frame?.scaleX).toBe(1);
		expect(frame?.scaleY).toBe(1);
		expect(frame?.cx).toBeCloseTo(200, 9);
		expect(frame?.cy).toBeCloseTo(100, 9);
		expect(frame?.width).toBeCloseTo(100, 9);
		expect(frame?.height).toBeCloseTo(50, 9);
	});

	it("fits a turned frame around a curve's bulge, not only its vertices", () => {
		// The arc bulges 60 above the chord, past both vertices.
		const points = [
			{ x: 0, y: 0, handleOut: { x: 0, y: -80 } },
			{ x: 100, y: 0, handleIn: { x: 0, y: -80 } },
		];
		const axisAligned = readCachedPolyFrame({ points }, 0);
		const turned = readCachedPolyFrame({ points }, 90);
		expect(axisAligned?.height).toBeGreaterThan(55);
		expect(turned?.rotation).toBe(90);
		expect(turned?.width).toBeCloseTo(axisAligned?.height ?? NaN, 9);
		expect(turned?.height).toBeCloseTo(axisAligned?.width ?? NaN, 9);
		expect(turned?.cx).toBeCloseTo(axisAligned?.cx ?? NaN, 9);
		expect(turned?.cy).toBeCloseTo(axisAligned?.cy ?? NaN, 9);
	});

	it("gives the same reference for the same points array and angle", () => {
		const points = createTurnedRectanglePoints(30);
		const first = readCachedPolyFrame({ points }, 30);
		expect(readCachedPolyFrame({ points }, 30)).toBe(first);
		expect(readCachedPolyFrame({ points }, 45)).not.toBe(first);
		expect(readCachedPolyFrame({ points: [...points] }, 30)).not.toBe(first);
	});

	it("gives null for a shape with no vertices", () => {
		expect(readCachedPolyFrame({ points: [] }, 0)).toBeNull();
		expect(readCachedPolyFrame({ points: [] }, 30)).toBeNull();
	});
});
