import { describe, expect, it } from "vitest";

import { measureUnder } from "../../measure/__tests__/support/measureUnder";
import type { FindFirstOverflow } from "../findFirstOverflow";
import { scanFirstOverflow, searchFirstOverflow } from "../findFirstOverflow";
import { layoutVisualLines } from "../layoutVisualLines";
import { createOffsetMeasurer, splitAuthoredLines } from "../textOffsets";
import { wrapLine } from "../wrapLine";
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

describe("layoutVisualLines on a line a longer stretch can measure narrower in", () => {
	let measuredCount = 0;
	// Any two characters measure far wider than three: the search, probing at one
	// character and then at three, steps over the pair a scan stops at.
	measureUnder({
		source: "estimate",
		createMeasurer: () => (text) => {
			measuredCount += 1;
			return text.length === 2 ? 1000 : text.length * 6;
		},
	});

	const AVAILABLE_WIDTH = 30;
	const ALLOWED_LINE = "ああああああああ";
	// A zero-width joiner shapes, so a line holding one is not vouched for.
	const DISALLOWED_LINE = "あ\u200dああああああ";

	/** The lines `wrapLine` gives the i-th authored line of `text` with `finders[i]`, and the widths it measured. */
	const wrapEveryLine = (text: string, finders: FindFirstOverflow[]) => {
		const { plain, measurer } = createOffsetMeasurer(text, FALLBACK_FONT);
		return splitAuthoredLines(plain).flatMap((line, index) =>
			wrapLine(plain, line, measurer, AVAILABLE_WIDTH, finders[index]),
		);
	};

	const layOut = (text: string) =>
		layoutVisualLines(text, FALLBACK_FONT, AVAILABLE_WIDTH).map(
			({ start, end, width }) => ({ start, end, width }),
		);

	it("scans a line holding a character outside the monotone set, measuring once per piece", () => {
		const scanned = wrapEveryLine(DISALLOWED_LINE, [scanFirstOverflow]);
		expect(scanned).not.toEqual(
			wrapEveryLine(DISALLOWED_LINE, [searchFirstOverflow]),
		);

		measuredCount = 0;
		wrapEveryLine(DISALLOWED_LINE, [scanFirstOverflow]);
		const scanCount = measuredCount;
		measuredCount = 0;
		expect(layOut(DISALLOWED_LINE)).toEqual(scanned);
		expect(measuredCount).toBe(scanCount);
	});

	it("still searches a line of monotone characters", () => {
		const searched = wrapEveryLine(ALLOWED_LINE, [searchFirstOverflow]);
		expect(searched).not.toEqual(
			wrapEveryLine(ALLOWED_LINE, [scanFirstOverflow]),
		);
		expect(layOut(ALLOWED_LINE)).toEqual(searched);
	});

	it("chooses for each authored line on its own", () => {
		const text = `${ALLOWED_LINE}\n${DISALLOWED_LINE}`;
		expect(layOut(text)).toEqual(
			wrapEveryLine(text, [searchFirstOverflow, scanFirstOverflow]),
		);
		expect(layOut(text)).not.toEqual(
			wrapEveryLine(text, [searchFirstOverflow, searchFirstOverflow]),
		);
		expect(layOut(text)).not.toEqual(
			wrapEveryLine(text, [scanFirstOverflow, scanFirstOverflow]),
		);
	});
});
