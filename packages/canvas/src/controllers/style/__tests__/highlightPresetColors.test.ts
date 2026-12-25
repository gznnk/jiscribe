import { describe, expect, it } from "vitest";

import type { RgbaColor } from "../../../foundation/color/parseRgbaColor";
import { parseRgbaColor } from "../../../foundation/color/parseRgbaColor";
import {
	darkCanvasTheme,
	lightCanvasTheme,
} from "../../../foundation/theme/themePresets";
import { PRESET_COLORS } from "../../ui/menu/ObjectMenu/ObjectMenuConstants";
import { HIGHLIGHT_PRESET_COLORS } from "../highlightPresetColors";

type Rgb = Pick<RgbaColor, "r" | "g" | "b">;

const readColor = (color: string): RgbaColor => {
	const parsed = parseRgbaColor(color);
	if (parsed === null) {
		throw new Error(`not a color this test can read: ${color}`);
	}
	return parsed;
};

/** What a translucent color looks like painted over an opaque one. */
const paintOver = (color: RgbaColor, under: Rgb): Rgb => {
	const blend = (top: number, bottom: number): number =>
		top * color.alpha + bottom * (1 - color.alpha);
	return {
		r: blend(color.r, under.r),
		g: blend(color.g, under.g),
		b: blend(color.b, under.b),
	};
};

/** WCAG 2 relative luminance. */
const relativeLuminance = ({ r, g, b }: Rgb): number => {
	const linear = (channel: number): number => {
		const share = channel / 255;
		return share <= 0.04045 ? share / 12.92 : ((share + 0.055) / 1.055) ** 2.4;
	};
	return 0.2126 * linear(r) + 0.7152 * linear(g) + 0.0722 * linear(b);
};

/** WCAG 2 contrast ratio, from 1 to 21. */
const contrastRatio = (left: Rgb, right: Rgb): number => {
	const luminances = [relativeLuminance(left), relativeLuminance(right)];
	return (Math.max(...luminances) + 0.05) / (Math.min(...luminances) + 0.05);
};

describe("HIGHLIGHT_PRESET_COLORS", () => {
	it("are the palette's own colors of the same names, made translucent", () => {
		expect(HIGHLIGHT_PRESET_COLORS.map(({ name }) => name)).toEqual([
			"Yellow",
			"Green",
			"Blue",
			"Pink",
			"Orange",
			"Gray",
		]);
		for (const { name, value } of HIGHLIGHT_PRESET_COLORS) {
			const opaque = PRESET_COLORS.find((preset) => preset.name === name);
			expect(value.slice(0, 7)).toBe(opaque?.value);
			expect(readColor(value).alpha).toBeLessThan(1);
		}
	});

	const places = [lightCanvasTheme, darkCanvasTheme].flatMap(
		({ colorScheme, tokens }) =>
			(["canvasBg", "objectSurface"] as const).map(
				(token) =>
					[
						`the ${colorScheme} theme's ${token}`,
						tokens[token],
						tokens.objectInk,
					] as const,
			),
	);

	it.each(places)(
		"keep the ink at a contrast of 4.5 or more over %s",
		(_place, under, ink) => {
			for (const { name, value } of HIGHLIGHT_PRESET_COLORS) {
				const highlighted = paintOver(readColor(value), readColor(under));
				expect(
					contrastRatio(highlighted, readColor(ink)),
					name,
				).toBeGreaterThanOrEqual(4.5);
			}
		},
	);
});
