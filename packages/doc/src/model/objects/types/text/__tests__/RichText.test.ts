import { describe, expect, it } from "vitest";

import {
	isRichText,
	isTextRun,
	PARAGRAPH_TEXT_RUN_KEYS,
	TEXT_RUN_KEYS,
} from "../RichText";

describe("isTextRun", () => {
	it("accepts a run with or without styling", () => {
		expect(isTextRun({ text: "" })).toBe(true);
		expect(isTextRun({ text: "hello", fontWeight: "bold" })).toBe(true);
		expect(
			isTextRun({
				text: "hello",
				fontColor: "auto",
				fontSize: 14,
				fontFamily: "serif",
				fontWeight: "bold",
				fontStyle: "italic",
				textDecoration: "underline",
			}),
		).toBe(true);
	});

	it("accepts the marks, a link this build would not open included", () => {
		expect(
			isTextRun({
				text: "hello",
				link: "https://example.com",
				highlight: "#ffff00",
				code: true,
			}),
		).toBe(true);
		// Whether it may be opened is asked where it is written and drawn: failing here
		// would read the whole body as no text at all.
		expect(isTextRun({ text: "hello", link: "docs/setup.md" })).toBe(true);
	});

	it("rejects a mistyped mark", () => {
		expect(isTextRun({ text: "x", link: 1 })).toBe(false);
		expect(isTextRun({ text: "x", highlight: true })).toBe(false);
		expect(isTextRun({ text: "x", code: false })).toBe(false);
	});

	it("rejects a bare string, a missing text, and a mistyped style", () => {
		expect(isTextRun("hello")).toBe(false);
		expect(isTextRun({})).toBe(false);
		expect(isTextRun({ text: 1 })).toBe(false);
		expect(isTextRun({ text: "x", fontSize: "14" })).toBe(false);
		expect(isTextRun({ text: "x", fontWeight: 700 })).toBe(false);
	});
});

describe("PARAGRAPH_TEXT_RUN_KEYS", () => {
	it("is what a run holds less the size and the family, which the paragraph's kind decides", () => {
		expect(PARAGRAPH_TEXT_RUN_KEYS).toEqual(
			TEXT_RUN_KEYS.filter((key) => key !== "fontSize" && key !== "fontFamily"),
		);
		expect(PARAGRAPH_TEXT_RUN_KEYS).toHaveLength(TEXT_RUN_KEYS.length - 2);
	});
});

describe("isRichText", () => {
	it("accepts both forms of one body of text", () => {
		expect(isRichText("hello")).toBe(true);
		expect(isRichText("")).toBe(true);
		expect(isRichText([])).toBe(true);
		expect(
			isRichText([{ text: "a" }, { text: "b", fontStyle: "italic" }]),
		).toBe(true);
	});

	it("rejects rows, which are a different content kind", () => {
		expect(isRichText(["id", "name"])).toBe(false);
		expect(isRichText(undefined)).toBe(false);
		expect(isRichText({ text: "a" })).toBe(false);
	});
});
