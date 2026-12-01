import { describe, expect, it } from "vitest";

import { parseTableTsv } from "../parseTableTsv";
import { TABLE_PASTE_LIMITS } from "../tablePasteLimits";

describe("parseTableTsv", () => {
	it("reads tabs between cells and \\n between rows", () => {
		expect(parseTableTsv("a\tb\nc\td")).toEqual([
			["a", "b"],
			["c", "d"],
		]);
	});

	it("reads \\r\\n between rows and ignores one line break at the end", () => {
		expect(parseTableTsv("a\tb\r\nc\td\r\n")).toEqual([
			["a", "b"],
			["c", "d"],
		]);
	});

	it("ignores only one line break at the end, an empty row before it kept", () => {
		expect(parseTableTsv("a\n\n")).toEqual([["a"], [""]]);
	});

	it("reads a quoted field holding tabs, line breaks and doubled quotes", () => {
		expect(parseTableTsv('"a\tb"\t"two\r\nlines"\t"say ""hi"""')).toEqual([
			["a\tb", "two\nlines", 'say "hi"'],
		]);
	});

	it("keeps what follows a closing quote up to the next delimiter", () => {
		expect(parseTableTsv('"a"b\tc')).toEqual([["ab", "c"]]);
	});

	it("reads a quote that never closes as written", () => {
		expect(parseTableTsv('"open\tx')).toEqual([['"open', "x"]]);
	});

	it("keeps a quote inside an unquoted field", () => {
		expect(parseTableTsv('5" pipe')).toEqual([['5" pipe']]);
	});

	it("keeps rows as long as the text made them", () => {
		expect(parseTableTsv("a\tb\nc\nd\t")).toEqual([
			["a", "b"],
			["c"],
			["d", ""],
		]);
	});

	it("reads the empty text as one empty cell", () => {
		expect(parseTableTsv("")).toEqual([[""]]);
	});

	it("reads up to the limits", () => {
		const rows = parseTableTsv(
			Array.from({ length: TABLE_PASTE_LIMITS.rowCount }, () => "x").join("\n"),
		);
		expect(rows).toHaveLength(TABLE_PASTE_LIMITS.rowCount);
		expect(
			parseTableTsv(`${"x\t".repeat(TABLE_PASTE_LIMITS.columnCount - 1)}x`),
		).toEqual([Array(TABLE_PASTE_LIMITS.columnCount).fill("x")]);
	});

	it.each([
		[
			"rows",
			Array.from({ length: TABLE_PASTE_LIMITS.rowCount + 1 }, () => "x").join(
				"\n",
			),
		],
		["columns", "x\t".repeat(TABLE_PASTE_LIMITS.columnCount)],
		[
			"cells",
			Array.from({ length: 201 }, () => `${"x\t".repeat(99)}x`).join("\n"),
		],
	])("gives up once the %s read pass the limits", (_label, text) => {
		expect(parseTableTsv(text)).toBeNull();
	});
});
