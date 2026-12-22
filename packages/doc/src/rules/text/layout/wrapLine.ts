import type { FindFirstOverflow } from "./findFirstOverflow";
import { isSpaceCharacter } from "./isSpaceCharacter";
import type { OffsetMeasurer, TextRange } from "./textOffsets";

/**
 * Characters a line may break between without a space, matching the CSS default
 * for CJK. Kinsoku (no break before a closing bracket or a full stop) is not
 * applied, so a line ending in such a character can be counted as breaking one
 * character earlier than a browser lays it out.
 */
const CJK_BREAKABLE_PATTERN = /[⺀-〿ぁ-㏿㐀-䶿一-鿿가-힣豈-﫿︰-﹏＀-｠￠-￦]/;

/**
 * The smallest pieces a line may not be broken inside: a run of non-space
 * characters with its trailing spaces attached (a break is allowed after them),
 * or a single CJK character. Run boundaries do not split a unit — a word stays
 * one word however much of it is styled.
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
		if (CJK_BREAKABLE_PATTERN.test(char)) {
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
