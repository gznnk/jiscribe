import { describe, expect, it } from "vitest";

import { sampleCubicBezier } from "../../points/sampleCubicBezier";
import type { Point } from "../../types/Point";
import type { PolyVertex } from "../../types/PolyVertex";
import { calcDistanceToSegment } from "../calcDistanceToSegment";
import { calcPolySegmentBezier } from "../calcPolySegmentBezier";
import { flattenPolySegment } from "../flattenPolySegment";
import { flattenPolyVertices } from "../flattenPolyVertices";

/** Distance from `point` to the nearest chord of `polyline`. */
const distanceToPolyline = (point: Point, polyline: readonly Point[]): number =>
	Math.min(
		...polyline
			.slice(1)
			.map((end, index) => calcDistanceToSegment(point, polyline[index], end)),
	);

const bulge: [PolyVertex, PolyVertex] = [
	{ x: 0, y: 0, handleOut: { x: 0, y: -60 } },
	{ x: 100, y: 0, handleIn: { x: 0, y: -60 } },
];

describe("flattenPolySegment", () => {
	it("gives a straight segment's two ends alone, without its unused handles", () => {
		expect(
			flattenPolySegment(
				{ x: 0, y: 0, handleIn: { x: 5, y: 5 } },
				{ x: 10, y: 0, handleIn: { x: 0, y: 0 }, handleOut: { x: 3, y: 3 } },
				0.1,
			),
		).toEqual([
			{ x: 0, y: 0 },
			{ x: 10, y: 0 },
		]);
	});

	it("keeps every chord of a curve within the tolerance", () => {
		const flattened = flattenPolySegment(bulge[0], bulge[1], 0.1);
		const curve = calcPolySegmentBezier(bulge[0], bulge[1]);
		const dense = sampleCubicBezier(
			curve.p0,
			curve.control1,
			curve.control2,
			curve.p3,
			1000,
		);
		const worst = Math.max(
			...dense.map((point) => distanceToPolyline(point, flattened)),
		);
		expect(worst).toBeLessThanOrEqual(0.1);
		expect(flattened.length).toBeGreaterThan(2);
		expect(flattened[0]).toEqual({ x: 0, y: 0 });
		expect(flattened[flattened.length - 1]).toEqual({ x: 100, y: 0 });
	});

	it("takes more points for a finer tolerance, capped at 64 chords", () => {
		const coarse = flattenPolySegment(bulge[0], bulge[1], 1);
		const fine = flattenPolySegment(bulge[0], bulge[1], 0.01);
		expect(fine.length).toBeGreaterThan(coarse.length);
		expect(flattenPolySegment(bulge[0], bulge[1], 0)).toHaveLength(65);
		expect(flattenPolySegment(bulge[0], bulge[1], -1)).toHaveLength(65);
		expect(flattenPolySegment(bulge[0], bulge[1], Number.NaN)).toHaveLength(65);
	});

	it("bends by only one handle when the other side is left out", () => {
		const flattened = flattenPolySegment(
			{ x: 0, y: 0, handleOut: { x: 0, y: 90 } },
			{ x: 90, y: 0 },
			0.1,
		);
		expect(Math.max(...flattened.map((point) => point.y))).toBeGreaterThan(20);
	});
});

describe("flattenPolyVertices", () => {
	it("returns no points for no vertices and the vertex alone for one", () => {
		expect(flattenPolyVertices([], true, 0.1)).toEqual([]);
		expect(
			flattenPolyVertices(
				[{ x: 1, y: 2, handleOut: { x: 5, y: 5 } }],
				true,
				0.1,
			),
		).toEqual([{ x: 1, y: 2 }]);
	});

	it("gives an all-straight shape's vertices as plain points", () => {
		const vertices = [
			{ x: 0, y: 0 },
			{ x: 10, y: 0 },
			{ x: 10, y: 10 },
		];
		expect(flattenPolyVertices(vertices, true, 0.1)).toEqual(vertices);
		expect(flattenPolyVertices(vertices, false, 0.1)).toEqual(vertices);
	});

	it("flattens the closing segment of a closed shape without repeating the first vertex", () => {
		const vertices: PolyVertex[] = [
			{ x: 0, y: 0, handleIn: { x: -40, y: 0 } },
			{ x: 100, y: 0 },
			{ x: 100, y: 100, handleOut: { x: -40, y: 0 } },
		];
		const closed = flattenPolyVertices(vertices, true, 0.1);
		const open = flattenPolyVertices(vertices, false, 0.1);
		expect(open).toEqual([
			{ x: 0, y: 0 },
			{ x: 100, y: 0 },
			{ x: 100, y: 100 },
		]);
		expect(closed.slice(0, 3)).toEqual(open);
		expect(closed.length).toBeGreaterThan(3);
		expect(closed[closed.length - 1]).not.toEqual({ x: 0, y: 0 });
	});
});
