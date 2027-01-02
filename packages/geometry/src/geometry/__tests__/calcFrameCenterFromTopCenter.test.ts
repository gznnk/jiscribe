import { describe, it, expect } from "vitest";

import { calcFrameCenterFromTopCenter } from "../../geometry/calcFrameCenterFromTopCenter";
import { calcFrameKeyPoint } from "../../geometry/calcFrameKeyPoint";
import type { Dimensions, Transform } from "../../types";

const SIZE: Dimensions = { width: 40, height: 20 };

describe("calcFrameCenterFromTopCenter", () => {
	it("is half a box below the point when upright", () => {
		expect(
			calcFrameCenterFromTopCenter({ x: 80, y: 40 }, SIZE, {
				rotation: 0,
				scaleX: 1,
				scaleY: 1,
			}),
		).toEqual({ x: 80, y: 50 });
	});

	it("is half a box above the point when flipped vertically", () => {
		expect(
			calcFrameCenterFromTopCenter({ x: 80, y: 40 }, SIZE, {
				rotation: 0,
				scaleX: -1,
				scaleY: -1,
			}),
		).toEqual({ x: 80, y: 30 });
	});

	it("is half a box to the left of the point when turned a quarter", () => {
		const center = calcFrameCenterFromTopCenter({ x: 80, y: 40 }, SIZE, {
			rotation: 90,
			scaleX: 1,
			scaleY: 1,
		});
		expect(center.x).toBeCloseTo(70);
		expect(center.y).toBeCloseTo(40);
	});

	it("answers the point itself for a zero-height box", () => {
		expect(
			calcFrameCenterFromTopCenter(
				{ x: 5, y: 6 },
				{ width: 30, height: 0 },
				{ rotation: 45, scaleX: -1, scaleY: 1 },
			),
		).toEqual({ x: 5, y: 6 });
	});

	it.each<Transform>([
		{ rotation: 0, scaleX: 1, scaleY: 1 },
		{ rotation: 37, scaleX: 1, scaleY: 1 },
		{ rotation: 90, scaleX: -1, scaleY: 1 },
		{ rotation: 180, scaleX: 1, scaleY: -1 },
		{ rotation: 210, scaleX: -1, scaleY: -1 },
	])("round-trips the frame's top-center key point under %o", (transform) => {
		const center = calcFrameCenterFromTopCenter({ x: 12.5, y: -7.25 }, SIZE, {
			...transform,
		});
		const topCenter = calcFrameKeyPoint(
			{ cx: center.x, cy: center.y, ...SIZE, ...transform },
			"topCenter",
		);
		expect(topCenter.x).toBeCloseTo(12.5);
		expect(topCenter.y).toBeCloseTo(-7.25);
	});
});
