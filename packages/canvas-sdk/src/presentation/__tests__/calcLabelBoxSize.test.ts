import { BODY_TEXT_SLOT_ID } from "@jiscribe/canvas";
import type { TextSlots } from "@jiscribe/canvas";
import {
	createEstimateTextMeasurement,
	LABEL_TEXT_STYLE_DEFAULTS,
	offerTextMeasurement,
	TEXT_BOX_PADDING_X,
	TEXT_BOX_PADDING_Y,
	TEXT_LINE_HEIGHT,
} from "@jiscribe/doc";
import { describe, expect, it, vi } from "vitest";

import { calcLabelBoxSize } from "../calcLabelBoxSize";

/**
 * Widths come from the non-browser fallback of the measurement (characters ×
 * fontSize × 0.6), so they are proportional rather than faithful — but they are
 * exact, which is what lets the sizes below be pinned rather than compared.
 */
const CHAR_WIDTH_RATIO = 0.6;

const estimate = createEstimateTextMeasurement(CHAR_WIDTH_RATIO);
const createMeasurer = vi.fn(estimate.createMeasurer);

// The same estimate under a stronger source than the setup's, so it is adopted in
// its place and the measurements can be counted.
offerTextMeasurement({ source: "font-metrics", createMeasurer });

/** calcTextBlockSize's floor for a box holding no text (TEXT_BLOCK_MIN_WIDTH). */
const MIN_WIDTH = 16;

/** The fraction calcTextBlockSize adds so the browser's own layout cannot clip the last character (TEXT_BLOCK_WIDTH_SLACK). */
const WIDTH_SLACK = 2;

/** The box the longest line of `charCount` characters takes at `fontSize`. */
const expectedWidth = (charCount: number, fontSize: number): number =>
	Math.max(
		MIN_WIDTH,
		charCount * fontSize * CHAR_WIDTH_RATIO +
			TEXT_BOX_PADDING_X * 2 +
			WIDTH_SLACK,
	);

/** The box `lineCount` lines take at `fontSize`; an empty text is still one line. */
const expectedHeight = (lineCount: number, fontSize: number): number =>
	lineCount * fontSize * TEXT_LINE_HEIGHT + TEXT_BOX_PADDING_Y * 2;

const slots = (slot: TextSlots[string]): TextSlots => ({
	[BODY_TEXT_SLOT_ID]: slot,
});

describe("calcLabelBoxSize", () => {
	// The shapes placing such a label themselves size it from here, so the
	// defaults they spread into their docs (LABEL_TEXT_STYLE_DEFAULTS) have to be
	// the ones measured with.
	it("sizes an absent slot as one empty line at the default font size", () => {
		expect(calcLabelBoxSize(undefined, BODY_TEXT_SLOT_ID)).toEqual({
			width: MIN_WIDTH,
			height: expectedHeight(1, LABEL_TEXT_STYLE_DEFAULTS.fontSize),
		});
	});

	it("sizes a slot that is not there like a shape holding no text at all", () => {
		expect(
			calcLabelBoxSize(slots({ text: "Customer" }), "no-such-slot"),
		).toEqual(calcLabelBoxSize(undefined, BODY_TEXT_SLOT_ID));
	});

	it("sizes an empty string as one empty line, down to the minimum width", () => {
		expect(calcLabelBoxSize(slots({ text: "" }), BODY_TEXT_SLOT_ID)).toEqual({
			width: MIN_WIDTH,
			height: expectedHeight(1, LABEL_TEXT_STYLE_DEFAULTS.fontSize),
		});
	});

	it("measures with the slot's own font size where it sets one, keeping the other fallbacks", () => {
		expect(
			calcLabelBoxSize(
				slots({ text: "Alpha", fontSize: 24 }),
				BODY_TEXT_SLOT_ID,
			),
		).toEqual({
			width: expectedWidth("Alpha".length, 24),
			height: expectedHeight(1, 24),
		});
	});

	it("widens to the longest line and heightens per authored newline", () => {
		expect(
			calcLabelBoxSize(slots({ text: "one\nthree" }), BODY_TEXT_SLOT_ID),
		).toEqual({
			width: expectedWidth("three".length, LABEL_TEXT_STYLE_DEFAULTS.fontSize),
			height: expectedHeight(2, LABEL_TEXT_STYLE_DEFAULTS.fontSize),
		});
	});

	it("measures over the type defaults it is handed instead of the label ones", () => {
		expect(
			calcLabelBoxSize(slots({ text: "VPC" }), BODY_TEXT_SLOT_ID, {
				fontSize: 14,
			}),
		).toEqual({
			width: expectedWidth("VPC".length, 14),
			height: expectedHeight(1, 14),
		});
	});

	it("measures an unchanged slot once, however often its box is asked for", () => {
		const text = slots({ text: "Customer" });
		const size = calcLabelBoxSize(text, BODY_TEXT_SLOT_ID);
		createMeasurer.mockClear();
		expect(calcLabelBoxSize({ ...text }, BODY_TEXT_SLOT_ID)).toEqual(size);
		expect(createMeasurer).not.toHaveBeenCalled();

		// A slot of the same content that is another object is measured.
		calcLabelBoxSize(slots({ text: "Customer" }), BODY_TEXT_SLOT_ID);
		expect(createMeasurer).toHaveBeenCalled();
	});
});
