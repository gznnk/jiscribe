import type { NestedCanvasFit } from "@jiscribe/doc";
import type { Point } from "@jiscribe/geometry";
import { describe, expect, it } from "vitest";

import type { Viewport } from "../../../../rendering/Viewport";
import { ZOOM } from "../../camera/zoom";
import { buildOuterDocumentTransform } from "../buildOuterDocumentTransform";
import {
	mapViewportIntoFrame,
	mapViewportOutOfFrame,
	mapViewportOutOfFrameUnclamped,
} from "../mapViewportThroughFit";

const FIT: NestedCanvasFit = { scale: 0.25, offsetX: 200, offsetY: -40 };

const OUTER_VIEWPORT: Viewport = {
	minX: -30,
	minY: 20,
	width: 1200,
	height: 800,
	zoom: 1.5,
};

/** Where a point is drawn, in px of the viewport. */
const toScreen = (viewport: Viewport, point: Point): Point => ({
	x: (point.x - viewport.minX) * viewport.zoom,
	y: (point.y - viewport.minY) * viewport.zoom,
});

describe("mapViewportOutOfFrameUnclamped", () => {
	it("undoes mapViewportIntoFrame, whatever the zoom", () => {
		for (const zoom of [ZOOM.MIN / 3, 1.5, ZOOM.MAX * 7]) {
			const viewport = { ...OUTER_VIEWPORT, zoom };
			const mapped = mapViewportOutOfFrameUnclamped(
				mapViewportIntoFrame(viewport, FIT),
				FIT,
			);
			expect(mapped.zoom).toBeCloseTo(zoom, 10);
			expect(mapped.minX).toBeCloseTo(viewport.minX, 10);
			expect(mapped.minY).toBeCloseTo(viewport.minY, 10);
			expect(mapped.width).toBe(viewport.width);
			expect(mapped.height).toBe(viewport.height);
		}
	});
});

describe("mapViewportOutOfFrame", () => {
	it("holds a zoom past the end about the centre of the view", () => {
		const inside = mapViewportIntoFrame(
			{ ...OUTER_VIEWPORT, zoom: ZOOM.MAX * 2 },
			FIT,
		);
		const unclamped = mapViewportOutOfFrameUnclamped(inside, FIT);
		const clamped = mapViewportOutOfFrame(inside, FIT);
		expect(clamped.zoom).toBe(ZOOM.MAX);
		const centre = {
			x: unclamped.minX + unclamped.width / (2 * unclamped.zoom),
			y: unclamped.minY + unclamped.height / (2 * unclamped.zoom),
		};
		expect(toScreen(clamped, centre).x).toBeCloseTo(600, 8);
		expect(toScreen(clamped, centre).y).toBeCloseTo(400, 8);
	});
});

describe("buildOuterDocumentTransform", () => {
	it("draws an outer point inside where the outer view had it on screen", () => {
		const match = /^scale\((\S+)\) translate\((\S+) (\S+)\)$/.exec(
			buildOuterDocumentTransform(FIT),
		);
		const [scale, translateX, translateY] = (match ?? []).slice(1).map(Number);
		const outerPoint = { x: 310, y: 75 };
		const drawnInside = {
			x: (outerPoint.x + translateX) * scale,
			y: (outerPoint.y + translateY) * scale,
		};
		const inside = mapViewportIntoFrame(OUTER_VIEWPORT, FIT);
		const before = toScreen(OUTER_VIEWPORT, outerPoint);
		const after = toScreen(inside, drawnInside);
		expect(after.x).toBeCloseTo(before.x, 8);
		expect(after.y).toBeCloseTo(before.y, 8);
	});
});
