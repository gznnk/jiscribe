import { describe, expect, it } from "vitest";

import { measureUnder } from "../../measure/__tests__/support/measureUnder";
import { layoutVisualLines } from "../layoutVisualLines";
import { FALLBACK_FONT } from "./support/fallbackFont";

describe("layoutVisualLines measurement count", () => {
	let measuredCount = 0;
	measureUnder({
		source: "estimate",
		createMeasurer: (font) => (text) => {
			measuredCount += 1;
			return text.length * font.fontSize * 0.6;
		},
	});

	it("measures a visual line a logarithmic number of times, not once per character", () => {
		// 600 CJK characters at 30 a line: 20 lines, where a scan measured 620 times.
		measuredCount = 0;
		const lines = layoutVisualLines("あ".repeat(600), FALLBACK_FONT, 180);
		expect(lines).toHaveLength(20);
		expect(measuredCount).toBeLessThan(250);
	});

	it("measures a line that fits whole without measuring it again", () => {
		measuredCount = 0;
		layoutVisualLines("あ".repeat(20), FALLBACK_FONT, 1000);
		// Probes at 1, 3, 7, 15 and 20 characters; the last is the line's width.
		expect(measuredCount).toBe(5);
	});
});
