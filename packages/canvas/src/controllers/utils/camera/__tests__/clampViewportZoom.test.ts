import { describe, expect, it } from "vitest";

import type { Viewport } from "../../../../rendering/Viewport";
import { clampViewportZoom } from "../clampViewportZoom";
import type { ZoomRange } from "../zoom";

const RANGE: ZoomRange = { min: 0.5, max: 4, scale: 1 };

const viewportAt = (zoom: number): Viewport => ({
	minX: -30,
	minY: 20,
	width: 1200,
	height: 800,
	zoom,
});

const centreOf = ({ minX, minY, width, height, zoom }: Viewport) => ({
	x: minX + width / (2 * zoom),
	y: minY + height / (2 * zoom),
});

describe("clampViewportZoom", () => {
	it("hands back a view within the range, its ends included", () => {
		for (const zoom of [RANGE.min, 1.5, RANGE.max]) {
			const viewport = viewportAt(zoom);
			expect(clampViewportZoom(viewport, RANGE)).toBe(viewport);
		}
	});

	it.each([
		[0.1, RANGE.min],
		[9, RANGE.max],
	])("brings a zoom of %d to %d about the centre", (zoom, clampedZoom) => {
		const viewport = viewportAt(zoom);
		const clamped = clampViewportZoom(viewport, RANGE);
		expect(clamped).toMatchObject({
			width: viewport.width,
			height: viewport.height,
			zoom: clampedZoom,
		});
		expect(centreOf(clamped).x).toBeCloseTo(centreOf(viewport).x, 8);
		expect(centreOf(clamped).y).toBeCloseTo(centreOf(viewport).y, 8);
	});
});
