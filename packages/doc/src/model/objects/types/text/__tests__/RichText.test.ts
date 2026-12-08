import { describe, expect, it } from "vitest";

import { isRichText, isTextRun } from "../RichText";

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

	it("rejects a bare string, a missing text, and a mistyped style", () => {
		expect(isTextRun("hello")).toBe(false);
		expect(isTextRun({})).toBe(false);
		expect(isTextRun({ text: 1 })).toBe(false);
		expect(isTextRun({ text: "x", fontSize: "14" })).toBe(false);
		expect(isTextRun({ text: "x", fontWeight: 700 })).toBe(false);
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
