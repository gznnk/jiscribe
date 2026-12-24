import { describe, expect, it } from "vitest";

import { scanFirstOverflow } from "../findFirstOverflow";
import { isSpaceCharacter } from "../isSpaceCharacter";
import type { OffsetMeasurer } from "../textOffsets";
import { wrapLine } from "../wrapLine";

/** The visual lines of `plain` in a box holding `capacity` code points, each code point one wide. */
const wrapByCodePoints = (plain: string, capacity: number): string[] => {
	const measurer: OffsetMeasurer = {
		width: (start, end) => [...plain.slice(start, end)].length,
		lineHeight: () => 1,
	};
	return wrapLine(
		plain,
		{ start: 0, end: plain.length },
		measurer,
		capacity,
		scanFirstOverflow,
	).map((line) => plain.slice(line.start, line.end));
};

/**
 * Whether the line may break between two of `char`: three of them after a word
 * then share its line as far as they fit, where a run moves to the next line whole.
 */
const isBreakable = (char: string): boolean => {
	const [firstLine, secondLine] = wrapByCodePoints(`ab ${char.repeat(3)}`, 5);
	if (firstLine === `ab ${char.repeat(2)}` && secondLine === char) {
		return true;
	}
	if (firstLine === "ab " && secondLine === char.repeat(3)) {
		return false;
	}
	throw new Error(`neither broken nor kept whole: ${JSON.stringify(char)}`);
};

type CodePointRange = readonly [number, number];

/** Ranges of the Basic Multilingual Plane a line may break inside, unassigned code points between them included. */
const BREAKABLE_BMP_RANGES: readonly CodePointRange[] = [
	[0x2e80, 0x303f],
	[0x3041, 0x4dbf], // kana to enclosed CJK, and Han, which adjoin
	[0x4e00, 0xa4c6], // Han and Yi, which adjoin
	[0xa838, 0xa838], // North Indic rupee mark
	[0xa960, 0xa97c], // Hangul Jamo Extended-A
	[0xa980, 0xa9c6], // Javanese, its punctuation from here to U+A9C9 left out
	[0xa9ca, 0xa9df], // Javanese
	[0xaa00, 0xaa5c], // Cham, its punctuation from here on left out
	[0xac00, 0xd7a3],
	[0xd7b0, 0xd7fb], // Hangul Jamo Extended-B
	[0xf900, 0xfaff], // CJK compatibility ideographs
	[0xfe30, 0xfe4f],
	[0xff00, 0xff60],
	[0xffe0, 0xffe6],
];

/** The same for the planes above it that hold any, by plane number. */
const BREAKABLE_ASTRAL_RANGES: Readonly<
	Record<number, readonly CodePointRange[]>
> = {
	1: [
		[0x11000, 0x11046], // Brahmi, its punctuation from here to U+11048 left out
		[0x11049, 0x11075], // Brahmi
		[0x1107f, 0x1107f], // Brahmi number joiner
		[0x11300, 0x11374], // Grantha
		[0x11380, 0x113e2], // Tulu-Tigalari
		[0x11900, 0x1193e], // Dives Akuru
		[0x11940, 0x11940],
		[0x11942, 0x11943],
		[0x11950, 0x11959], // Dives Akuru digits
		[0x11ee0, 0x11ef6], // Makasar
		[0x11f00, 0x11f42], // Kawi
		[0x11f45, 0x11f5a], // Kawi
		[0x11fdd, 0x11fe0], // Tamil currency signs
		[0x16100, 0x16139], // Gurung Khema
		[0x16fe0, 0x16fe3], // Tangut, Nushu and Han iteration marks
		[0x16ff0, 0x16ff6], // Han reading marks and signs
		[0x17000, 0x18aff], // Tangut, Khitan from here on left out
		[0x18d00, 0x18df2], // Tangut
		[0x1b000, 0x1b2fb], // historic and small kana, Nushu
		[0x1e2ff, 0x1e2ff], // Wancho currency sign
		[0x1ecac, 0x1ecac], // Indic Siyaq
		[0x1ecb0, 0x1ecb0], // Indic Siyaq
		[0x1f000, 0x1f0ff], // game tiles and cards
		[0x1f1ae, 0x1f39b], // flags, enclosed ideographs, emoji
		[0x1f39e, 0x1f3b4], // emoji, 🎵 and 🎶 from here on left out
		[0x1f3b7, 0x1f3bb],
		[0x1f3bd, 0x1f49f], // emoji, 💠 from here on left out
		[0x1f4a1, 0x1f4a1],
		[0x1f4a3, 0x1f4a3],
		[0x1f4a5, 0x1f4ae], // emoji, 💯 from here on left out
		[0x1f4b0, 0x1f4b0],
		[0x1f4b3, 0x1f4ff],
		[0x1f507, 0x1f516], // emoji, 🔗 to 🔤 from here on left out
		[0x1f525, 0x1f531], // emoji, 🔴 and other buttons from here on left out
		[0x1f54a, 0x1f5d3],
		[0x1f5dc, 0x1f5f3],
		[0x1f5fa, 0x1f64f],
		[0x1f680, 0x1f6ff], // transport emoji, alchemical symbols from here on left out
		[0x1f774, 0x1f776],
		[0x1f77b, 0x1f77f],
		[0x1f7d5, 0x1f7ff], // colored shapes, arrows from here on left out
		[0x1f90c, 0x1f9ff], // emoji, chess symbols from here on left out
		[0x1fa58, 0x1faff], // emoji
		[0x1fc00, 0x1fffd], // reserved for emoji
	],
	2: [[0x20000, 0x2ffff]], // Han
	3: [[0x30000, 0x3fffd]], // Han
	14: [
		[0xe0020, 0xe007f], // emoji tag characters
		[0xe0100, 0xe01ef], // ideographic variation selectors
	],
};

/** The ranges of the 65,536 code points of `plane` that `isBreakable` accepts. */
const collectBreakableRanges = (plane: number): CodePointRange[] => {
	const ranges: [number, number][] = [];
	const planeStart = plane * 0x10000;
	for (
		let codePoint = planeStart;
		codePoint <= planeStart + 0xffff;
		codePoint += 1
	) {
		const char = String.fromCodePoint(codePoint);
		if (isSpaceCharacter(char) || !isBreakable(char)) {
			continue;
		}
		const lastRange = ranges.at(-1);
		if (lastRange !== undefined && lastRange[1] === codePoint - 1) {
			lastRange[1] = codePoint;
		} else {
			ranges.push([codePoint, codePoint]);
		}
	}
	return ranges;
};

describe("wrapLine: which characters a line may break between", () => {
	it.each([
		["\u{E000}", "private use"],
		["\u{A4D0}", "Lisu"],
		["\u{1D400}", "mathematical alphanumeric"],
		["🔴", "an emoji Chrome does not break after"],
	])("keeps a run of %j whole (%s)", (char) => {
		expect(isBreakable(char)).toBe(false);
	});

	it.each([
		["😀", "an emoji Chrome breaks after"],
		["\u{20BB7}", "astral Han"],
		["\u{A000}", "Yi"],
		["\u{F900}", "CJK compatibility ideograph"],
		["\u{1B000}", "historic kana"],
		["\u{AA00}", "Cham"],
	])("breaks a run of %j between characters (%s)", (char) => {
		expect(isBreakable(char)).toBe(true);
	});

	it.each([
		["葛", "\u{E0100}", "an ideographic variation selector"],
		["🏴", "\u{E0067}", "an emoji tag character"],
		["\u{A984}", "\u{A9B3}", "a combining mark"],
		["\u{A984}", "\u{A9C0}", "a virama"],
		["\u{AA00}", "\u{AA40}", "a final consonant"],
		["\u{A000}", "\u{A015}", "an iteration mark"],
		["\u{1100}", "\u{A960}", "Hangul Jamo Extended-A"],
		["\u{AC00}", "\u{D7CB}", "Hangul Jamo Extended-B"],
	])(
		"leaves the character after %j on its line, apart from the next word: %j (%s)",
		(base, follower) => {
			expect(wrapByCodePoints(`${base}${follower}abc`, 4)).toEqual([
				`${base}${follower}`,
				"abc",
			]);
		},
	);

	it("breaks between flags", () => {
		expect(wrapByCodePoints("ab 🇯🇵🇺🇸", 5)).toEqual(["ab 🇯🇵", "🇺🇸"]);
	});

	it("keeps a mark with its base where the script does not break between letters", () => {
		// Meetei Mayek: a letter and its vowel sign.
		const syllable = "\u{ABC0}\u{ABE3}";
		expect(wrapByCodePoints(`ab ${syllable.repeat(2)}`, 6)).toEqual([
			"ab ",
			syllable.repeat(2),
		]);
	});

	it.each([
		["\u{D83D}", "high"],
		["\u{DE00}", "low"],
	])("joins a lone surrogate to the run around it (%j, %s)", (surrogate) => {
		expect(wrapByCodePoints(`ab x${surrogate}y`, 5)).toEqual([
			"ab ",
			`x${surrogate}y`,
		]);
	});

	it("breaks between exactly the listed characters of the Basic Multilingual Plane", () => {
		expect(collectBreakableRanges(0)).toEqual(BREAKABLE_BMP_RANGES);
	});

	// The planes left out are unassigned (4 to 13) or private use (15 and 16).
	it.each([1, 2, 3, 14])(
		"breaks between exactly the listed characters of plane %i",
		(plane) => {
			expect(collectBreakableRanges(plane)).toEqual(
				BREAKABLE_ASTRAL_RANGES[plane],
			);
		},
	);
});
