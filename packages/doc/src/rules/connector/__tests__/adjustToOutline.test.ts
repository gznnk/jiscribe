import type { TransformedFrame } from "@jiscribe/geometry";
import { describe, it, expect } from "vitest";

import { adjustToOutline } from "../adjustToOutline";

const frameAt = (
	cx: number,
	cy: number,
	width: number,
	height: number,
): TransformedFrame => ({
	cx,
	cy,
	width,
	height,
	rotation: 0,
	scaleX: 1,
	scaleY: 1,
});

const point = (x: number, y: number) => ({ x, y });

describe("adjustToOutline", () => {
	it("frame is null → returns point as-is", () => {
		const p = point(10, 20);
		const toward = point(50, 50);
		expect(adjustToOutline(p, toward, null, "rect")).toEqual(p);
	});

	it("frame is undefined → returns point as-is", () => {
		const p = point(10, 20);
		const toward = point(50, 50);
		expect(adjustToOutline(p, toward, undefined, "rect")).toEqual(p);
	});

	it.each([undefined, "none"] as const)(
		"a geometry whose frame is no outline (%s) → returns point as-is",
		(geometry) => {
			const p = point(0, 0);
			const frame = frameAt(0, 0, 100, 100);
			expect(adjustToOutline(p, point(200, 0), frame, geometry)).toEqual(p);
		},
	);

	it("rect center → returns the outward-facing outline point (horizontal)", () => {
		// rect: cx=0, cy=0, width=100, height=100
		// toward is (200, 0) (rightward) → near the right edge of the outline (50, 0)
		const frame = frameAt(0, 0, 100, 100);
		const p = point(0, 0);
		const toward = point(200, 0);
		const result = adjustToOutline(p, toward, frame, "rect");
		expect(result).not.toBeNull();
		// heading toward the right edge, so x ≈ 50
		expect(result!.x).toBeCloseTo(50, 0);
		expect(result!.y).toBeCloseTo(0, 0);
	});

	it("ellipse center → returns the outward-facing outline point (vertical)", () => {
		// ellipse: cx=0, cy=0, rx=60, ry=40
		const frame = frameAt(0, 0, 120, 80);
		const p = point(0, 0);
		const toward = point(0, 100);
		const result = adjustToOutline(p, toward, frame, "ellipse");
		expect(result).not.toBeNull();
		// heading toward the bottom edge, so y ≈ 40
		expect(result!.y).toBeCloseTo(40, 0);
		expect(result!.x).toBeCloseTo(0, 0);
	});

	it("point geometry → snaps onto the box the content derived, like a rect", () => {
		const frame = frameAt(0, 0, 100, 100);
		const result = adjustToOutline(point(0, 0), point(200, 0), frame, "point");
		expect(result).not.toBeNull();
		expect(result!.x).toBeCloseTo(50, 0);
		expect(result!.y).toBeCloseTo(0, 0);
	});

	it("poly geometry without an outline → returns point as-is", () => {
		// A poly shape is only ever adjusted through the real polygon its registry
		// supplies; its bounding box is not an outline to snap to.
		const frame = frameAt(0, 0, 100, 100);
		const p = point(0, 0);
		expect(adjustToOutline(p, point(200, 0), frame, "poly")).toEqual(p);
	});

	it("toward is inside the shape → returns null (no intersection)", () => {
		// rect 100x100, toward is the interior point (10, 10)
		const frame = frameAt(0, 0, 100, 100);
		const p = point(0, 0);
		const toward = point(10, 10);
		// the direction from center to interior has no intersection → null
		const result = adjustToOutline(p, toward, frame, "rect");
		expect(result).toBeNull();
	});
});
