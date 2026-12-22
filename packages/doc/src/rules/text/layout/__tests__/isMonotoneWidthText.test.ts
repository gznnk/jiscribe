import { describe, expect, it } from "vitest";

import { isMonotoneWidthText } from "../isMonotoneWidthText";

describe("isMonotoneWidthText", () => {
	it.each([
		["", "an empty line"],
		["日本語の文章を、折り返して「表示」する。", "Japanese with punctuation"],
		["AVATAR T. Wave, office", "English with kerning pairs"],
		["Order 注文 (v2)", "mixed Latin and CJK"],
		["ＡＢＣ１２３！？　（全角）", "fullwidth forms"],
		["café → © ① ×", "precomposed accents and symbols"],
		["Ελληνικά кириллица 한국어", "Greek, Cyrillic, precomposed Hangul"],
		["a\tb", "a tab"],
	])("accepts %j (%s)", (text) => {
		expect(isMonotoneWidthText(text)).toBe(true);
	});

	it.each([
		["family 👨\u200d👩\u200d👧", "an emoji ZWJ sequence"],
		["🇯🇵", "a flag"],
		["cafe\u0301", "e followed by a combining acute"],
		["سلام", "Arabic"],
		["नमस्ते", "Devanagari"],
		["𠮷野家", "an astral Han character"],
		["a\u200cb", "a zero-width non-joiner"],
		["☺\ufe0f", "a variation selector"],
		["a\u202eb", "a bidi control"],
	])("rejects %j (%s)", (text) => {
		expect(isMonotoneWidthText(text)).toBe(false);
	});
});
