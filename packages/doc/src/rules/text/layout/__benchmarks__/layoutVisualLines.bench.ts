import { bench, describe } from "vitest";

import type { TextMeasureFont } from "../../measure/TextMeasureFont";
import {
	offerTextMeasurement,
	resetTextMeasurementForTests,
} from "../../measure/textMeasurementSlot";
import { layoutVisualLines } from "../layoutVisualLines";

// The estimate the package's vitest setup offers charges a string by its length
// alone, which hides what wrapping costs: every real measurement (canvas
// measureText, fontkit's layout) walks the characters it is given. This one walks
// them too, looking each advance up the way a face's metrics table is read, so
// the cost follows the characters measured. Its absolute times say nothing about
// a host's.
const advanceByCodePoint = new Map<number, number>();
resetTextMeasurementForTests();
offerTextMeasurement({
	source: "estimate",
	createMeasurer: (font) => (text) => {
		let width = 0;
		for (const char of text) {
			const codePoint = char.codePointAt(0) ?? 0;
			let advance = advanceByCodePoint.get(codePoint);
			if (advance === undefined) {
				advance = codePoint > 0x2e80 ? 1 : 0.6;
				advanceByCodePoint.set(codePoint, advance);
			}
			width += advance * font.fontSize;
		}
		return width;
	},
});

const FONT: TextMeasureFont = {
	fontSize: 10,
	fontFamily: "Noto Sans JP",
	fontWeight: "normal",
};

/** Width a halfwidth character of {@link FONT} takes; a fullwidth one takes {@link FONT}'s size. */
const CHAR_WIDTH = 6;

const JAPANESE_SENTENCE =
	"日本語の文章を折り返して表示するための計測を行います。";

const ENGLISH_WORDS =
	"the quick brown fox jumps over a lazy dog while measuring text width in lines".split(
		" ",
	);

const buildEnglishParagraph = (length: number): string => {
	const words: string[] = [];
	for (let index = 0; words.join(" ").length < length; index += 1) {
		words.push(ENGLISH_WORDS[index % ENGLISH_WORDS.length]);
	}
	return words.join(" ").slice(0, length);
};

const CASES = [
	{
		name: "600 Japanese characters, 30 a line",
		text: JAPANESE_SENTENCE.repeat(30).slice(0, 600),
		availableWidth: 30 * FONT.fontSize,
	},
	{
		name: "600 English characters, about 12 words a line",
		text: buildEnglishParagraph(600),
		availableWidth: 75 * CHAR_WIDTH,
	},
	{
		name: "a 20-character label that fits",
		text: "Order Service (v2) x",
		availableWidth: 400,
	},
	{
		name: "one 300-character unbroken token, 30 a line",
		text: `https://example.com/${"a1b2c3d4e5".repeat(28)}`,
		availableWidth: 30 * CHAR_WIDTH,
	},
];

describe("layoutVisualLines", () => {
	for (const { name, text, availableWidth } of CASES) {
		bench(name, () => {
			layoutVisualLines(text, FONT, availableWidth);
		});
	}
});
