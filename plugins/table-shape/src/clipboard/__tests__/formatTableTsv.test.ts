import { describe, expect, it } from "vitest";

import { formatTableTsv } from "../formatTableTsv";
import { parseTableTsv } from "../parseTableTsv";

describe("formatTableTsv", () => {
	it("separates cells by tabs and rows by \\n, with no line break after the last row", () => {
		expect(
			formatTableTsv([
				["a", "b"],
				["c", "d"],
			]),
		).toBe("a\tb\nc\td");
	});

	it.each([
		["a line break", "two\nlines", '"two\nlines"'],
		["a carriage return", "a\rb", '"a\rb"'],
		["a tab", "a\tb", '"a\tb"'],
		["a quote, doubled inside", 'say "hi"', '"say ""hi"""'],
	])("quotes a value holding %s", (_label, value, written) => {
		expect(formatTableTsv([[value, "x"]])).toBe(`${written}\tx`);
	});

	it("writes one empty cell as the empty text", () => {
		expect(formatTableTsv([[""]])).toBe("");
	});

	it("is read back by parseTableTsv as written", () => {
		const values = [
			['say "hi"', "a\tb", ""],
			["two\nlines", "plain", '"'],
		];

		expect(parseTableTsv(formatTableTsv(values))).toEqual(values);
	});
});
