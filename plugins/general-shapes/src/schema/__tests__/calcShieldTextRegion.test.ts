import { TEXT_LINE_HEIGHT } from "@jiscribe/canvas-sdk/doc";
import { describe, it, expect } from "vitest";

import { SHIELD_DOC_DEFAULTS } from "../shield/ShieldDoc";
import { shieldOutline } from "../shield/shieldOutline";
import { calcShieldTextRegion } from "../textRegions";

/**
 * How far right of the centre the shield's outline reaches at a depth, read off
 * the sampled outline by interpolating between the two points around it.
 */
const calcOutlineHalfWidthAt = (
	width: number,
	height: number,
	y: number,
): number => {
	const rightSide = shieldOutline({ width, height }).filter(
		(point) => point.x >= 0,
	);
	for (let index = 1; index < rightSide.length; index += 1) {
		const above = rightSide[index - 1];
		const below = rightSide[index];
		if (above.y <= y && y <= below.y && below.y > above.y) {
			const ratio = (y - above.y) / (below.y - above.y);
			return above.x + (below.x - above.x) * ratio;
		}
	}
	throw new Error(`the outline has no point at depth ${y}`);
};

describe("calcShieldTextRegion", () => {
	it("insets top, sides and bottom by ratios of the box", () => {
		const region = calcShieldTextRegion({ width: 200, height: 100 });
		expect(region.x).toBeCloseTo(-100 + 200 * 0.12);
		expect(region.width).toBeCloseTo(200 * (1 - 0.12 * 2));
		expect(region.y).toBeCloseTo(-50 + 100 * 0.07);
		expect(region.height).toBeCloseTo(100 * (1 - 0.07 - 0.3));
	});

	it("holds a line centred on the box at the default size, so a body on the whole height stays inside", () => {
		const region = calcShieldTextRegion(SHIELD_DOC_DEFAULTS);
		const { fontSize } = SHIELD_DOC_DEFAULTS;
		if (fontSize === undefined) {
			throw new Error("the shield's defaults state no fontSize");
		}
		const halfLine = (fontSize * TEXT_LINE_HEIGHT) / 2;
		expect(region.y).toBeLessThanOrEqual(-halfLine);
		expect(region.y + region.height).toBeGreaterThanOrEqual(halfLine);
	});

	it.each([
		{ width: 100, height: 120 },
		{ width: 200, height: 74 },
		{ width: 80, height: 240 },
	])(
		"keeps its lower corners clear of the flanks: $width x $height",
		({ width, height }) => {
			const region = calcShieldTextRegion({ width, height });
			const regionBottom = region.y + region.height;
			const outlineHalfWidth = calcOutlineHalfWidthAt(
				width,
				height,
				regionBottom,
			);
			// At least 0.06 of the width must stay clear on each side.
			expect(outlineHalfWidth - (region.x + region.width)).toBeGreaterThan(
				width * 0.06,
			);
			expect(region.x + outlineHalfWidth).toBeGreaterThan(width * 0.06);
		},
	);
});
