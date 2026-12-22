import type { FindFirstOverflow } from "./findFirstOverflow";
import { isSpaceCharacter } from "./isSpaceCharacter";
import type { OffsetMeasurer, TextRange } from "./textOffsets";

/**
 * Characters a line may break between without a space.
 *
 * In U+A000–U+ABFF, U+D7A4–U+F8FF and from U+10000 on, they are the ones Chrome
 * breaks between two of, probed one code point at a time: a block can hold both
 * kinds, so a range runs across unassigned code points but never across an
 * assigned one Chrome keeps joined. Elsewhere the ranges are the blocks CJK
 * text is written in, not all that Chrome breaks between: halfwidth katakana,
 * small form variants and emoji such as U+2600 are among those left out.
 *
 * In the probed part, a character that only ever follows another (a combining
 * mark, an ideographic variation selector) is listed where the characters it
 * follows are. Left out, it would open a unit with the word after it, and the line
 * could break between it and its base. That does happen to U+FE00–U+FE0F, which
 * are not listed: an emoji listed here can part from the U+FE0F after it. So can a
 * letter from its script's punctuation, left out where Chrome does not break
 * between two of it.
 *
 * Matching is by code point, so an emoji sequence (joined, modified, a flag) is
 * not kept together, and a lone surrogate matches nothing: it stays in the run
 * around it.
 *
 * Kinsoku (no break before a closing bracket or a full stop) is not applied, so a
 * line ending in such a character can be counted as breaking one character
 * earlier than a browser lays it out.
 */
const BREAKABLE_CHARACTER_PATTERN = new RegExp(
	// eslint-disable-next-line no-misleading-character-class -- a mark after another range is an entry of its own, not combined with it
	`[${[
		"\\u2E80-\\u303F", // CJK and Kangxi radicals, CJK symbols and punctuation
		"\\u3041-\\u33FF", // kana, Bopomofo, Hangul compatibility jamo, enclosed CJK, squared units
		"\\u3400-\\u4DBF\\u4E00-\\u9FFF\\uF900-\\uFAFF", // Han
		"\\uAC00-\\uD7A3", // precomposed Hangul syllables
		"\\uFE30-\\uFE4F\\uFF00-\\uFF60\\uFFE0-\\uFFE6", // vertical and fullwidth forms
		"\\uA960-\\uA97C\\uD7B0-\\uD7FB", // Hangul Jamo Extended-A and -B: Chrome breaks between the syllables they write, though not between two of them
		"\\uA000-\\uA4C6", // Yi, its iteration mark and radicals
		"\\uA838\\u{11FDD}-\\u{11FE0}\\u{1E2FF}\\u{1ECAC}\\u{1ECB0}", // Indic currency and accounting signs
		"\\uA980-\\uA9C6\\uA9CA-\\uA9DF", // Javanese and its marks
		"\\uAA00-\\uAA5C", // Cham and its marks
		"\\u{11000}-\\u{11046}\\u{11049}-\\u{11075}\\u{1107F}", // Brahmi and its marks; the number joiner, so it stays with the number before it
		"\\u{11300}-\\u{11374}", // Grantha and its marks
		"\\u{11380}-\\u{113E2}", // Tulu-Tigalari and its marks
		"\\u{11900}-\\u{1193E}\\u{11940}\\u{11942}-\\u{11943}\\u{11950}-\\u{11959}", // Dives Akuru and its marks
		"\\u{11EE0}-\\u{11EF6}", // Makasar and its marks
		"\\u{11F00}-\\u{11F42}\\u{11F45}-\\u{11F5A}", // Kawi and its marks
		"\\u{16100}-\\u{16139}", // Gurung Khema and its marks
		"\\u{16FE0}-\\u{16FE3}\\u{16FF0}-\\u{16FF6}", // iteration marks, reading marks and other signs written with Tangut, Nushu and Han
		"\\u{17000}-\\u{18AFF}\\u{18D00}-\\u{18DF2}", // Tangut
		"\\u{1B000}-\\u{1B2FB}", // historic and small kana, Nushu
		"\\u{1F000}-\\u{1F0FF}", // game tiles and cards
		"\\u{1F1AE}-\\u{1F1FF}", // code points reserved before the regional indicators, and those: Chrome breaks between flags, though not inside one
		"\\u{1F200}-\\u{1F39B}\\u{1F39E}-\\u{1F3B4}\\u{1F3B7}-\\u{1F3BB}\\u{1F3BD}-\\u{1F3FF}", // enclosed ideographs, emoji up to the skin tones
		"\\u{1F400}-\\u{1F49F}\\u{1F4A1}\\u{1F4A3}\\u{1F4A5}-\\u{1F4AE}\\u{1F4B0}\\u{1F4B3}-\\u{1F4FF}", // emoji: animals, people, objects
		"\\u{1F507}-\\u{1F516}\\u{1F525}-\\u{1F531}\\u{1F54A}-\\u{1F5D3}\\u{1F5DC}-\\u{1F5F3}\\u{1F5FA}-\\u{1F64F}", // emoji: objects, faces, gestures
		"\\u{1F680}-\\u{1F6FF}\\u{1F774}-\\u{1F776}\\u{1F77B}-\\u{1F77F}\\u{1F7D5}-\\u{1F7FF}", // transport emoji, planet symbols, colored shapes
		"\\u{1F90C}-\\u{1F9FF}\\u{1FA58}-\\u{1FAFF}\\u{1FC00}-\\u{1FFFD}", // later emoji, code points reserved for more
		"\\u{20000}-\\u{3FFFD}", // Han of the ideographic planes
		"\\u{E0020}-\\u{E007F}\\u{E0100}-\\u{E01EF}", // emoji tag characters, ideographic variation selectors
	].join("")}]`,
	"u",
);

/**
 * The smallest pieces a line may not be broken inside: a run of non-space
 * characters with its trailing spaces attached (a break is allowed after them),
 * or a single breakable character. Run boundaries do not split a unit — a word
 * stays one word however much of it is styled.
 */
const splitIntoWrapUnits = (plain: string, line: TextRange): TextRange[] => {
	const units: TextRange[] = [];
	let unitStart = line.start;
	let offset = line.start;
	let previousWasSpace = false;

	const flush = (): void => {
		if (offset > unitStart) {
			units.push({ start: unitStart, end: offset });
		}
		unitStart = offset;
	};

	for (const char of plain.slice(line.start, line.end)) {
		const charEnd = offset + char.length;
		if (isSpaceCharacter(char)) {
			offset = charEnd;
			previousWasSpace = true;
			continue;
		}
		if (BREAKABLE_CHARACTER_PATTERN.test(char)) {
			flush();
			units.push({ start: offset, end: charEnd });
			offset = charEnd;
			unitStart = charEnd;
			previousWasSpace = false;
			continue;
		}
		// The spaces that ended the previous unit are also where it may break.
		if (previousWasSpace) {
			flush();
		}
		offset = charEnd;
		previousWasSpace = false;
	}
	flush();

	return units;
};

/** Offset the trailing spaces of a unit start at: where a break measures the unit up to. */
const unitBreakEnd = (plain: string, unit: TextRange): number => {
	let end = unit.end;
	while (end > unit.start && isSpaceCharacter(plain[end - 1])) {
		end -= 1;
	}
	return end;
};

/** A stretch of the text with its rendered width, trailing spaces included. */
type MeasuredRange = TextRange & { width: number };

/**
 * Breaks one authored line into the visual lines it occupies: units are packed
 * greedily, and a unit too long for an empty line is split between characters
 * (break-word).
 *
 * Every fit test measures the whole stretch from the line's start in one call
 * rather than adding up the pieces placed so far. What a piece takes depends on
 * its neighbours — the browser trims the space between two adjacent CJK
 * punctuation marks (`text-spacing-trim`) and kerns across a script boundary —
 * and none of that appears in a measurement that stops at the piece's edge, so
 * summed pieces overstate a line by up to half an em per adjacent pair. The box
 * a text of its own gets is measured whole (calcTextBlockSize), so measuring the
 * fit the same way is what keeps a line that sized its own box from wrapping
 * inside it.
 *
 * Which piece is the first not to fit is left to `findFirstOverflow`: every
 * unit rule here holds whichever finder the caller passes, and the finders agree
 * only where a longer stretch never measures narrower ({@link FindFirstOverflow}).
 *
 * @param plain - The flattened text `line` indexes into
 * @param line - One authored line, its newline left out
 * @param measurer - Measures stretches of `plain`, as `createOffsetMeasurer` builds it
 * @param availableWidth - Width a visual line may take, in local pixels, at least 1
 * @param findFirstOverflow - Finds the first piece not to fit; called with ends in the order a scan tries them and a `fits` that measures from the current line start
 * @returns The visual lines in order, each with its width as measured whole
 */
export const wrapLine = (
	plain: string,
	line: TextRange,
	measurer: OffsetMeasurer,
	availableWidth: number,
	findFirstOverflow: FindFirstOverflow,
): MeasuredRange[] => {
	const wrapped: MeasuredRange[] = [];
	let lineStart = line.start;
	// The last end measured to fit from lineStart, and its width, so a line closed
	// there is not measured again. Either finder probes past the last end that fit,
	// and every change of lineStart resets the pair.
	let fittingEnd = line.start;
	let fittingWidth = 0;

	const fitsFromLineStart = (end: number): boolean => {
		const width = measurer.width(lineStart, end);
		if (width > availableWidth) {
			return false;
		}
		fittingEnd = end;
		fittingWidth = width;
		return true;
	};

	const measureFromLineStart = (end: number): number =>
		end === fittingEnd ? fittingWidth : measurer.width(lineStart, end);

	const breakAt = (offset: number): void => {
		wrapped.push({
			start: lineStart,
			end: offset,
			width: measureFromLineStart(offset),
		});
		lineStart = offset;
		fittingEnd = offset;
		fittingWidth = 0;
	};

	const placeCharacters = (unit: TextRange): void => {
		// Spaces never decide a break, so only the non-space characters are candidates.
		const charStarts: number[] = [];
		const charEnds: number[] = [];
		let offset = unit.start;
		for (const char of plain.slice(unit.start, unit.end)) {
			const charEnd = offset + char.length;
			if (!isSpaceCharacter(char)) {
				charStarts.push(offset);
				charEnds.push(charEnd);
			}
			offset = charEnd;
		}
		let charIndex = 0;
		for (;;) {
			// A character a line starts at stays on it however wide it is.
			while (
				charIndex < charStarts.length &&
				charStarts[charIndex] <= lineStart
			) {
				charIndex += 1;
			}
			charIndex = findFirstOverflow(charEnds, charIndex, fitsFromLineStart);
			if (charIndex === charStarts.length) {
				return;
			}
			breakAt(charStarts[charIndex]);
		}
	};

	const units = splitIntoWrapUnits(plain, line);
	// Trailing spaces hang past the edge under pre-wrap, so they never decide a break.
	const unitBreakEnds = units.map((unit) => unitBreakEnd(plain, unit));
	let unitIndex = 0;
	for (;;) {
		unitIndex = findFirstOverflow(unitBreakEnds, unitIndex, fitsFromLineStart);
		if (unitIndex === units.length) {
			break;
		}
		const unit = units[unitIndex];
		unitIndex += 1;
		if (lineStart < unit.start) {
			breakAt(unit.start);
			if (fitsFromLineStart(unitBreakEnds[unitIndex - 1])) {
				continue;
			}
		}
		placeCharacters(unit);
	}
	wrapped.push({
		start: lineStart,
		end: line.end,
		width: measureFromLineStart(line.end),
	});

	return wrapped;
};
