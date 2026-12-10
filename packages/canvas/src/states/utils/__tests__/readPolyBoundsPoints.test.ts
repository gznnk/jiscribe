import type { ObjectFeatures } from "@jiscribe/doc";
import { describe, expect, it } from "vitest";

import { readPolyBoundsPoints } from "../readPolyBoundsPoints";

const polygonFeatures = {
	type: "polygon",
	geometry: "poly",
	fill: true,
	curve: true,
} as const satisfies ObjectFeatures;

describe("readPolyBoundsPoints", () => {
	it("gives the state's own points where no segment curves", () => {
		const points = [
			{ x: 0, y: 0, handleOut: { x: 0, y: 0 } },
			{ x: 100, y: 0 },
		];
		expect(readPolyBoundsPoints({ points })).toBe(points);
	});

	it("flattens a curved outline once per points array", () => {
		const points = [
			{ x: 0, y: 0, handleOut: { x: 0, y: -80 } },
			{ x: 100, y: 0, handleIn: { x: 0, y: -80 } },
		];
		const first = readPolyBoundsPoints({ points });
		expect(first.length).toBeGreaterThan(2);
		expect(readPolyBoundsPoints({ points })).toBe(first);
		expect(readPolyBoundsPoints({ points: [...points] })).not.toBe(first);
	});

	it("reads the closing segment where the type closes its outline", () => {
		const points = [
			{ x: 0, y: 0, handleIn: { x: -80, y: 0 } },
			{ x: 100, y: 0 },
			{ x: 0, y: 100 },
		];
		expect(readPolyBoundsPoints({ points })).toBe(points);
		const closed = readPolyBoundsPoints({ points, features: polygonFeatures });
		expect(Math.min(...closed.map(({ x }) => x))).toBeLessThan(-30);
	});
});
