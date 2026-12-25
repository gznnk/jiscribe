import { describe, expect, it } from "vitest";

import {
	clearInlineStyleFromRuns,
	isEmptyRichText,
	isSameRichText,
	joinRichTextLines,
	mapRichTextRangeStyle,
	normalizeRichText,
	readRichTextRangeStyle,
	remapRichText,
	richTextEndsWithNewline,
	richTextLength,
	richTextMaxFontSize,
	richTextToPlain,
	sliceRichText,
	splitRichTextLines,
	styleRichTextMatches,
	styleRichTextRange,
} from "../richText";

describe("richTextToPlain / richTextLength", () => {
	it("reads the characters of either form", () => {
		expect(richTextToPlain("hello")).toBe("hello");
		expect(richTextToPlain([{ text: "he" }, { text: "llo" }])).toBe("hello");
		expect(richTextLength("hello")).toBe(5);
		expect(richTextLength([{ text: "he" }, { text: "llo" }])).toBe(5);
		expect(richTextLength([])).toBe(0);
	});
});

describe("isEmptyRichText", () => {
	it("is true when no run holds a character", () => {
		expect(isEmptyRichText("")).toBe(true);
		expect(isEmptyRichText([])).toBe(true);
		expect(isEmptyRichText([{ text: "" }])).toBe(true);
		expect(isEmptyRichText([{ text: "", fontSize: 20 }, { text: "" }])).toBe(
			true,
		);
	});

	it("is false as soon as one character exists, whitespace and newlines included", () => {
		expect(isEmptyRichText("a")).toBe(false);
		expect(isEmptyRichText([{ text: "" }, { text: "a" }])).toBe(false);
		expect(isEmptyRichText("\n")).toBe(false);
		expect(isEmptyRichText(" ")).toBe(false);
		expect(isEmptyRichText([{ text: "\n" }])).toBe(false);
	});
});

describe("richTextEndsWithNewline", () => {
	it("reads the last character of either form", () => {
		expect(richTextEndsWithNewline("a\n")).toBe(true);
		expect(richTextEndsWithNewline([{ text: "a" }, { text: "b\n" }])).toBe(
			true,
		);
		expect(richTextEndsWithNewline("a\nb")).toBe(false);
		expect(richTextEndsWithNewline([{ text: "a\n" }, { text: "b" }])).toBe(
			false,
		);
	});

	it("looks past trailing empty runs", () => {
		expect(richTextEndsWithNewline([{ text: "a\n" }, { text: "" }])).toBe(true);
	});

	it("is false for an empty body", () => {
		expect(richTextEndsWithNewline("")).toBe(false);
		expect(richTextEndsWithNewline([])).toBe(false);
	});
});

describe("richTextMaxFontSize", () => {
	it("answers the slot's size for a plain string or runs that set none", () => {
		expect(richTextMaxFontSize("hello", 16)).toBe(16);
		expect(richTextMaxFontSize([{ text: "he", fontWeight: "bold" }], 16)).toBe(
			16,
		);
		expect(richTextMaxFontSize([], 16)).toBe(16);
	});

	it("answers the largest run size above the slot's", () => {
		expect(
			richTextMaxFontSize(
				[
					{ text: "a", fontSize: 24 },
					{ text: "b" },
					{ text: "c", fontSize: 40 },
				],
				16,
			),
		).toBe(40);
	});

	it("never answers below the slot's size", () => {
		expect(richTextMaxFontSize([{ text: "a", fontSize: 8 }], 16)).toBe(16);
	});
});

describe("normalizeRichText", () => {
	it("collapses to the plain string when nothing is styled", () => {
		expect(normalizeRichText([{ text: "hello" }])).toBe("hello");
		expect(normalizeRichText([{ text: "he" }, { text: "llo" }])).toBe("hello");
		expect(normalizeRichText([])).toBe("");
		expect(normalizeRichText([{ text: "" }])).toBe("");
	});

	it("merges adjacent runs drawn alike and drops empty ones", () => {
		expect(
			normalizeRichText([
				{ text: "he", fontWeight: "bold" },
				{ text: "", fontWeight: "bold" },
				{ text: "llo", fontWeight: "bold" },
			]),
		).toEqual([{ text: "hello", fontWeight: "bold" }]);
	});

	it("keeps runs that differ, and drops undefined-valued style keys", () => {
		expect(
			normalizeRichText([
				{ text: "a", fontWeight: "bold" },
				{ text: "b", fontWeight: undefined },
			]),
		).toEqual([{ text: "a", fontWeight: "bold" }, { text: "b" }]);
	});

	it("merges runs only when their marks match too", () => {
		expect(
			normalizeRichText([
				{ text: "a", link: "https://example.com/1" },
				{ text: "b", link: "https://example.com/1" },
				{ text: "c", link: "https://example.com/2" },
				{ text: "d", highlight: "yellow" },
				{ text: "e", code: true },
				{ text: "f" },
			]),
		).toEqual([
			{ text: "ab", link: "https://example.com/1" },
			{ text: "c", link: "https://example.com/2" },
			{ text: "d", highlight: "yellow" },
			{ text: "e", code: true },
			{ text: "f" },
		]);
	});

	it("keeps a lone run that carries nothing but a mark", () => {
		const marked = [{ text: "docs", link: "https://example.com" }];
		expect(normalizeRichText(marked)).toEqual(marked);
	});

	it("leaves a plain string alone", () => {
		expect(normalizeRichText("hello")).toBe("hello");
	});
});

describe("isSameRichText", () => {
	it("compares the canonical forms, so the two forms of one text match", () => {
		expect(isSameRichText("hello", [{ text: "hello" }])).toBe(true);
		expect(isSameRichText([{ text: "he" }, { text: "llo" }], "hello")).toBe(
			true,
		);
		expect(isSameRichText("", [])).toBe(true);
	});

	it("tells texts apart by their characters", () => {
		expect(isSameRichText("hello", "hell")).toBe(false);
		expect(
			isSameRichText(
				[{ text: "a", fontWeight: "bold" }, { text: "b" }],
				[{ text: "a", fontWeight: "bold" }, { text: "c" }],
			),
		).toBe(false);
	});

	it("tells texts apart by the styling of their runs", () => {
		expect(
			isSameRichText([{ text: "hello", fontWeight: "bold" }], "hello"),
		).toBe(false);
		expect(
			isSameRichText(
				[{ text: "ab", fontWeight: "bold" }],
				[{ text: "ab", fontStyle: "italic" }],
			),
		).toBe(false);
		// Same characters, cut at a different place: one run is drawn bold and the
		// other is not, so the two bodies are not drawn alike.
		expect(
			isSameRichText(
				[{ text: "ab", fontWeight: "bold" }, { text: "cd" }],
				[{ text: "a", fontWeight: "bold" }, { text: "bcd" }],
			),
		).toBe(false);
	});
});

describe("clearInlineStyleFromRuns", () => {
	it("drops the given typography and keeps the marks beside it", () => {
		expect(
			clearInlineStyleFromRuns(
				[
					{
						text: "docs",
						fontColor: "red",
						link: "https://example.com",
						highlight: "yellow",
						code: true,
					},
				],
				["fontColor"],
			),
		).toEqual([
			{
				text: "docs",
				link: "https://example.com",
				highlight: "yellow",
				code: true,
			},
		]);
	});
});

describe("splitRichTextLines / joinRichTextLines", () => {
	it("carries the marks through the cut and back", () => {
		const marked = [
			{ text: "a" },
			{ text: "b\nc", link: "https://example.com", code: true as const },
		];
		const lines = splitRichTextLines(marked);
		expect(lines).toEqual([
			[{ text: "a" }, { text: "b", link: "https://example.com", code: true }],
			[{ text: "c", link: "https://example.com", code: true }],
		]);
		expect(richTextToPlain(joinRichTextLines(lines))).toBe("ab\nc");
		expect(joinRichTextLines(lines)[1]).toMatchObject({
			link: "https://example.com",
		});
	});
});

describe("sliceRichText", () => {
	it("keeps the marks of the characters it cuts out", () => {
		expect(
			sliceRichText(
				[{ text: "see " }, { text: "docs", highlight: "yellow", code: true }],
				3,
				6,
			),
		).toEqual([{ text: " " }, { text: "do", highlight: "yellow", code: true }]);
	});

	const styled = [
		{ text: "abc" },
		{ text: "def", fontWeight: "bold" },
		{ text: "ghi" },
	];

	it("cuts across runs, keeping each piece's styling", () => {
		expect(sliceRichText(styled, 2, 7)).toEqual([
			{ text: "c" },
			{ text: "def", fontWeight: "bold" },
			{ text: "g" },
		]);
	});

	it("collapses to a plain string when the cut carries no styling", () => {
		expect(sliceRichText(styled, 0, 3)).toBe("abc");
		expect(sliceRichText("hello", 1, 3)).toBe("el");
	});

	it("clamps to the text and yields nothing for an empty range", () => {
		expect(sliceRichText(styled, -5, 100)).toEqual(styled);
		expect(sliceRichText(styled, 4, 4)).toBe("");
		expect(sliceRichText(styled, 7, 2)).toBe("");
	});
});

describe("mapRichTextRangeStyle", () => {
	it("hands each covered run its own styling and leaves the rest alone", () => {
		const seen: unknown[] = [];
		const restyled = mapRichTextRangeStyle(
			[
				{ text: "ab", textDecoration: "underline" },
				{ text: "cd" },
				{ text: "ef", fontWeight: "bold" },
			],
			1,
			3,
			(runStyle) => {
				seen.push(runStyle);
				return { ...runStyle, fontColor: "#d33" };
			},
		);
		expect(seen).toEqual([{ textDecoration: "underline" }, {}]);
		expect(restyled).toEqual([
			{ text: "a", textDecoration: "underline" },
			{ text: "b", textDecoration: "underline", fontColor: "#d33" },
			{ text: "c", fontColor: "#d33" },
			{ text: "d" },
			{ text: "ef", fontWeight: "bold" },
		]);
	});

	it("unsets a field the mapping leaves out, collapsing to a plain string when nothing is left", () => {
		expect(
			mapRichTextRangeStyle(
				[{ text: "hello", textDecoration: "underline" }],
				0,
				5,
				() => ({}),
			),
		).toBe("hello");
	});

	it("restyles nothing for an empty range, and never cuts a surrogate pair", () => {
		const mark = () => ({ fontWeight: "bold" });
		expect(mapRichTextRangeStyle("hello", 2, 2, mark)).toBe("hello");
		expect(mapRichTextRangeStyle("a😀b", 1, 2, mark)).toEqual([
			{ text: "a" },
			{ text: "😀", fontWeight: "bold" },
			{ text: "b" },
		]);
	});
});

describe("styleRichTextRange", () => {
	it("styles only the covered characters", () => {
		expect(styleRichTextRange("hello", 0, 2, { fontWeight: "bold" })).toEqual([
			{ text: "he", fontWeight: "bold" },
			{ text: "llo" },
		]);
	});

	it("overrides only the requested fields of a run it covers", () => {
		expect(
			styleRichTextRange([{ text: "hello", fontWeight: "bold" }], 0, 2, {
				fontColor: "#d33",
			}),
		).toEqual([
			{ text: "he", fontWeight: "bold", fontColor: "#d33" },
			{ text: "llo", fontWeight: "bold" },
		]);
	});

	it("merges back into a plain string when a style is applied over the whole text", () => {
		const bold = styleRichTextRange("hello", 0, 2, { fontWeight: "bold" });
		expect(styleRichTextRange(bold, 0, 5, { fontWeight: "normal" })).toEqual([
			{ text: "hello", fontWeight: "normal" },
		]);
	});

	it("styles nothing for an empty or inverted range", () => {
		expect(styleRichTextRange("hello", 2, 2, { fontWeight: "bold" })).toBe(
			"hello",
		);
		expect(styleRichTextRange("hello", 4, 1, { fontWeight: "bold" })).toBe(
			"hello",
		);
	});

	it("sets a mark, keeps the ones it does not name, and takes off a null one", () => {
		const linked = styleRichTextRange("see docs", 4, 8, {
			link: "https://example.com",
			code: true,
		});
		expect(linked).toEqual([
			{ text: "see " },
			{ text: "docs", link: "https://example.com", code: true },
		]);
		const unlinked = styleRichTextRange(linked, 4, 8, {
			link: null,
			fontWeight: "bold",
		});
		// Strict, so a `link` left behind as undefined would fail.
		expect(unlinked).toStrictEqual([
			{ text: "see " },
			{ text: "docs", code: true, fontWeight: "bold" },
		]);
	});

	it("takes a mark off the covered characters alone", () => {
		expect(
			styleRichTextRange(
				[{ text: "docs", link: "https://example.com" }],
				2,
				4,
				{ link: null },
			),
		).toEqual([{ text: "do", link: "https://example.com" }, { text: "cs" }]);
	});

	it("never cuts a surrogate pair in half", () => {
		// "😀" is two code units, so offset 1 lands inside it.
		expect(styleRichTextRange("a😀b", 1, 2, { fontWeight: "bold" })).toEqual([
			{ text: "a" },
			{ text: "😀", fontWeight: "bold" },
			{ text: "b" },
		]);
	});
});

describe("styleRichTextMatches", () => {
	const bold = { fontWeight: "bold" };

	it("styles every occurrence when none is picked", () => {
		expect(styleRichTextMatches("a-b-a", { match: "a" }, bold)).toEqual({
			kind: "styled",
			styled: [
				{ text: "a", fontWeight: "bold" },
				{ text: "-b-" },
				{ text: "a", fontWeight: "bold" },
			],
			occurrenceCount: 2,
		});
	});

	it("styles only the picked occurrence, counted from 1", () => {
		expect(
			styleRichTextMatches("a-b-a", { match: "a", occurrence: 2 }, bold),
		).toEqual({
			kind: "styled",
			styled: [{ text: "a-b-" }, { text: "a", fontWeight: "bold" }],
			occurrenceCount: 2,
		});
	});

	it("counts occurrences without overlap", () => {
		const styling = styleRichTextMatches("aaaa", { match: "aa" }, bold);
		expect(styling.kind === "styled" && styling.occurrenceCount).toBe(2);
	});

	it("matches across the runs a body is already split into", () => {
		expect(
			styleRichTextMatches(
				[{ text: "he", fontColor: "#d33" }, { text: "llo" }],
				{ match: "ell" },
				bold,
			),
		).toEqual({
			kind: "styled",
			styled: [
				{ text: "h", fontColor: "#d33" },
				{ text: "e", fontColor: "#d33", fontWeight: "bold" },
				{ text: "ll", fontWeight: "bold" },
				{ text: "o" },
			],
			occurrenceCount: 1,
		});
	});

	it("reports an empty match, a missing one and an occurrence past the last", () => {
		expect(styleRichTextMatches("hello", { match: "" }, bold)).toEqual({
			kind: "emptyMatch",
		});
		expect(styleRichTextMatches("hello", { match: "x" }, bold)).toEqual({
			kind: "notFound",
		});
		for (const occurrence of [0, 3, 1.5]) {
			expect(
				styleRichTextMatches("hello", { match: "l", occurrence }, bold),
			).toEqual({ kind: "occurrenceOutOfRange", occurrenceCount: 2 });
		}
	});

	it("leaves the body it was given untouched", () => {
		const body = [{ text: "hello" }];
		styleRichTextMatches(body, { match: "ell" }, bold);
		expect(body).toEqual([{ text: "hello" }]);
	});
});

describe("readRichTextRangeStyle", () => {
	const styled = [{ text: "abc", fontWeight: "bold" }, { text: "def" }];

	it("reads a value the whole range shares", () => {
		expect(readRichTextRangeStyle(styled, 0, 3, {})).toEqual({
			fontWeight: "bold",
		});
	});

	it("reads nothing for a field the range mixes", () => {
		expect(readRichTextRangeStyle(styled, 0, 6, {})).toEqual({});
	});

	it("falls back to the slot's own styling for what a run does not set", () => {
		expect(readRichTextRangeStyle(styled, 3, 6, { fontSize: 20 })).toEqual({
			fontSize: 20,
		});
		// The run's "bold" and the slot's "bold" are the same value, so the range is
		// uniform even though only one of them carries it.
		expect(
			readRichTextRangeStyle(styled, 0, 6, { fontWeight: "bold" }),
		).toEqual({ fontWeight: "bold" });
	});

	it("reads a mark the whole range shares, and none where only part of it carries it", () => {
		const linked = [
			{ text: "ab", link: "https://example.com", code: true as const },
			{ text: "cd", link: "https://example.com" },
		];
		expect(readRichTextRangeStyle(linked, 0, 4, {})).toEqual({
			link: "https://example.com",
		});
		expect(
			readRichTextRangeStyle([...linked, { text: "e" }], 0, 5, {}),
		).toEqual({});
	});

	it("reads the slot's own styling for an unstyled text or an empty range", () => {
		expect(readRichTextRangeStyle("hello", 0, 5, { fontSize: 12 })).toEqual({
			fontSize: 12,
		});
		expect(readRichTextRangeStyle(styled, 2, 2, { fontSize: 12 })).toEqual({
			fontSize: 12,
		});
	});
});

describe("remapRichText", () => {
	const styled = [
		{ text: "abc" },
		{ text: "def", fontWeight: "bold" },
		{ text: "ghi" },
	];

	it("passes an unstyled text through as it is", () => {
		expect(remapRichText("hello", "hell")).toBe("hell");
	});

	it("keeps the styling when the text did not change", () => {
		expect(remapRichText(styled, "abcdefghi")).toEqual(styled);
	});

	it("keeps the styling of the characters an insertion left alone", () => {
		expect(remapRichText(styled, "abcXdefghi")).toEqual([
			{ text: "abcX" },
			{ text: "def", fontWeight: "bold" },
			{ text: "ghi" },
		]);
	});

	it("continues the run text is typed into", () => {
		expect(remapRichText(styled, "abcdefXghi")).toEqual([
			{ text: "abc" },
			{ text: "defX", fontWeight: "bold" },
			{ text: "ghi" },
		]);
	});

	it("takes the following run's styling at the very start of the text", () => {
		expect(
			remapRichText([{ text: "def", fontWeight: "bold" }], "Xdef"),
		).toEqual([{ text: "Xdef", fontWeight: "bold" }]);
	});

	it("keeps the styling around a deletion", () => {
		expect(remapRichText(styled, "abcdfghi")).toEqual([
			{ text: "abc" },
			{ text: "df", fontWeight: "bold" },
			{ text: "ghi" },
		]);
	});

	it("collapses to a plain string once the styled characters are gone", () => {
		expect(remapRichText(styled, "abcghi")).toBe("abcghi");
		expect(remapRichText(styled, "")).toBe("");
	});

	it("continues the replaced stretch's styling when typing over a selection", () => {
		// The browser draws the replacement with the styling the selection began
		// with, so the carry-over has to match it — even though the character
		// before the selection is unstyled.
		expect(remapRichText(styled, "abcXYghi")).toEqual([
			{ text: "abc" },
			{ text: "XY", fontWeight: "bold" },
			{ text: "ghi" },
		]);
	});

	it("takes the replaced stretch's first styling when the selection spans runs", () => {
		// Replacement starting in the unstyled run stays unstyled, the bold part of
		// the selection notwithstanding; starting in the bold run it stays bold.
		expect(remapRichText(styled, "abXcdehi")).toBe("abXcdehi");
		expect(remapRichText(styled, "abcdXhi")).toEqual([
			{ text: "abc" },
			{ text: "dX", fontWeight: "bold" },
			{ text: "hi" },
		]);
	});

	describe("on a linked text", () => {
		const link = "https://example.com";
		const linked = (text: string) => ({ text, link });

		it.each([
			[
				"a word retyped at its end",
				[linked("docs v1")],
				"docs v2",
				[linked("docs v2")],
			],
			["its first letter retyped", [linked("docs")], "Docs", [linked("Docs")]],
			[
				"the words after a shared head retyped",
				[{ text: "see " }, linked("docs")],
				"see guides",
				[{ text: "see " }, linked("guides")],
			],
			["its head retyped", [linked("設計書")], "仕様書", [linked("仕様書")]],
			["all of it rewritten", [linked("API")], "料金表", "料金表"],
			[
				"words added after it",
				[linked("docs")],
				"docs and more",
				[linked("docs"), { text: " and more" }],
			],
			[
				"words added before it",
				[linked("docs")],
				"the docs",
				[{ text: "the " }, linked("docs")],
			],
			[
				"a letter typed inside it",
				[linked("docs")],
				"doXcs",
				[linked("doXcs")],
			],
			[
				"a stretch reaching out of it retyped",
				[linked("docs"), { text: " here" }],
				"doXhere",
				[linked("do"), { text: "Xhere" }],
			],
			[
				"a letter typed where two links meet",
				[linked("a"), { text: "b", link: "https://example.com/2" }],
				"aXb",
				[
					linked("a"),
					{ text: "X" },
					{ text: "b", link: "https://example.com/2" },
				],
			],
		])("%s", (_label, previous, nextPlain, expected) => {
			expect(remapRichText(previous, nextPlain)).toEqual(expected);
		});

		it("carries on the typography, code and highlight where it leaves the link", () => {
			expect(
				remapRichText(
					[
						{
							text: "docs",
							link,
							fontWeight: "bold",
							highlight: "yellow",
							code: true,
						},
					],
					"docs!",
				),
			).toEqual([
				{
					text: "docs",
					link,
					fontWeight: "bold",
					highlight: "yellow",
					code: true,
				},
				{ text: "!", fontWeight: "bold", highlight: "yellow", code: true },
			]);
		});
	});
});
