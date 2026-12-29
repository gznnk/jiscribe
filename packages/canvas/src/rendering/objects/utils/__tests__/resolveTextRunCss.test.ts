import { CANVAS_FONT_FAMILIES } from "@jiscribe/doc";
import { describe, expect, it } from "vitest";

import { resolveTextRunCss } from "../resolveTextRunCss";

/** The declarations a run's span gets, without the fields left to inherit. */
const declaredCss = (
	run: Parameters<typeof resolveTextRunCss>[0],
): Record<string, string> =>
	Object.fromEntries(
		Object.entries(resolveTextRunCss(run)).filter(
			([, value]) => value !== undefined,
		),
	);

describe("resolveTextRunCss", () => {
	it("declares nothing for a run that overrides nothing, nor for a link", () => {
		expect(declaredCss({})).toEqual({});
		expect(declaredCss({ link: "https://example.com/" })).toEqual({});
	});

	it("draws inline code in the monospace family on a rounded tint of its color", () => {
		expect(declaredCss({ code: true })).toEqual({
			fontFamily: CANVAS_FONT_FAMILIES.find(({ id }) => id === "mono")?.stack,
			backgroundColor: "color-mix(in srgb, currentColor 10%, transparent)",
			borderRadius: "3px",
			boxDecorationBreak: "clone",
		});
	});

	it("lets a run's own family and its highlight win over what code gives", () => {
		expect(
			declaredCss({ code: true, fontFamily: "serif", highlight: "#ffe08a" }),
		).toEqual({
			fontFamily: "serif",
			backgroundColor: "#ffe08a",
			borderRadius: "3px",
			boxDecorationBreak: "clone",
		});
	});

	// The shorthand would take an image, and fetch it.
	it("paints a highlight as a background color, never as a background", () => {
		expect(declaredCss({ highlight: "#ffe08a" })).toEqual({
			backgroundColor: "#ffe08a",
		});
	});
});
