import { isString } from "@jiscribe/basic-validators";

import type { InlineTextStyle } from "../../../model/objects/types/text/InlineTextStyle";
import type {
	TextRun,
	RichText,
} from "../../../model/objects/types/text/RichText";
import type {
	TextRunStyle,
	TextRunStyleChange,
} from "../../../model/objects/types/text/TextRunMarks";
import {
	hasTextRunStyle,
	isSameTextRunStyle,
	TEXT_RUN_STYLE_KEYS,
} from "../../../model/objects/types/text/TextRunMarks";
import { pickDefinedInlineTextStyle } from "../style/pickDefinedInlineTextStyle";
import { pickDefinedTextRunStyle } from "../style/pickDefinedTextRunStyle";

/**
 * The characters of a body of text, with the styling dropped: what the plain-text
 * readers (the editor, measurement, search, export) work with.
 *
 * @param rich - The body to flatten
 * @returns The concatenated run texts, or the string itself
 */
export const richTextToPlain = (rich: RichText): string =>
	isString(rich) ? rich : rich.map((run) => run.text).join("");

/**
 * Character count of a body of text, in UTF-16 code units.
 *
 * @param rich - The body to measure; counted without building the flattened string
 */
export const richTextLength = (rich: RichText): number =>
	isString(rich)
		? rich.length
		: rich.reduce((total, run) => total + run.text.length, 0);

/**
 * Whether a body of text holds no character at all, the check behind "is there a
 * caption / label / body to draw", made without building the flattened string.
 *
 * @param rich - The body to test; styling is not read, so a run that carries only
 *   a style and no character does not make it non-empty
 * @returns True for `""`, `[]` and a run list whose every `text` is `""`. False as
 *   soon as one character exists, a lone `"\n"` or whitespace included
 */
export const isEmptyRichText = (rich: RichText): boolean =>
	isString(rich) ? rich === "" : rich.every((run) => run.text === "");

/**
 * Whether a body of text ends in a newline, i.e. its last line is an empty one
 * the layout counts (layoutVisualLines) but a trailing line break draws no line
 * box for. What the drawing sides read to put a `<br>` behind such a text.
 *
 * @param rich - The body to read; "" and `[]` are false, an empty body having
 *   no newline
 * @returns True when the last character, across every run (empty runs skipped),
 *   is "\n"
 */
export const richTextEndsWithNewline = (rich: RichText): boolean => {
	if (isString(rich)) {
		return rich.endsWith("\n");
	}
	for (let index = rich.length - 1; index >= 0; index -= 1) {
		const { text } = rich[index];
		if (text !== "") {
			return text.endsWith("\n");
		}
	}
	return false;
};

/**
 * The largest type size anything in a body of text is drawn at.
 *
 * @param rich - The body to read; a plain string carries no size of its own
 * @param baseFontSize - The size the slot draws with, in CSS px at zoom 1; a run
 *   that sets no `fontSize` is drawn at it, and it is also the floor, so runs all
 *   set smaller than the slot still answer `baseFontSize`
 * @returns The larger of `baseFontSize` and every run's own `fontSize`
 */
export const richTextMaxFontSize = (
	rich: RichText,
	baseFontSize: number,
): number =>
	isString(rich)
		? baseFontSize
		: rich.reduce(
				(maxFontSize, run) => Math.max(maxFontSize, run.fontSize ?? 0),
				baseFontSize,
			);

/**
 * The run list form, for the interval arithmetic below. An empty text yields no
 * run at all, which is what keeps `[]` and `""` from being two different empties.
 */
const toRuns = (rich: RichText): TextRun[] => {
	if (!isString(rich)) {
		return rich;
	}
	return rich === "" ? [] : [{ text: rich }];
};

/** Runs covering `[start, end)`, each cut to the part inside it; offsets outside the text are ignored. */
const sliceRuns = (runs: TextRun[], start: number, end: number): TextRun[] => {
	const sliced: TextRun[] = [];
	let runStart = 0;
	for (const run of runs) {
		const runEnd = runStart + run.text.length;
		const from = Math.max(start, runStart);
		const to = Math.min(end, runEnd);
		if (from < to) {
			sliced.push({
				...run,
				text: run.text.slice(from - runStart, to - runStart),
			});
		}
		runStart = runEnd;
	}
	return sliced;
};

/**
 * The body with the given fields dropped from every run that overrode them, so a
 * value set on the whole text actually shows: a property set on the shape wins
 * over the ranges it was set on part of the text, rather than leaving them
 * untouched and the shape looking unchanged. A run's marks (TextRunMarks) are not
 * among the fields: nothing set on the whole text replaces one.
 *
 * @param rich - The body to strip; a plain string has no override to drop
 * @param keys - The fields to drop; the rest of a run's styling stays
 * @returns The stripped body, in canonical form
 */
export const clearInlineStyleFromRuns = (
	rich: RichText,
	keys: readonly (keyof InlineTextStyle)[],
): RichText => {
	if (isString(rich) || keys.length === 0) {
		return rich;
	}
	return normalizeRichText(
		rich.map((run) => {
			const stripped: TextRun = { ...run };
			for (const key of keys) {
				delete stripped[key];
			}
			return stripped;
		}),
	);
};

/**
 * The lines of a body, split at its authored newlines, each keeping the styling
 * of its own characters. The inverse of {@link joinRichTextLines}, and what turns
 * one edited body back into the rows a row-partitioned slot holds.
 *
 * @param rich - The body to split; the newlines themselves are dropped
 * @returns One entry per line, never empty (an empty body is one empty line)
 */
export const splitRichTextLines = (rich: RichText): RichText[] => {
	const plain = richTextToPlain(rich);
	const lines: RichText[] = [];
	let start = 0;
	for (let offset = 0; offset <= plain.length; offset += 1) {
		if (offset === plain.length || plain[offset] === "\n") {
			lines.push(sliceRichText(rich, start, offset));
			start = offset + 1;
		}
	}
	return lines;
};

/**
 * One body from several, joined by newlines: how a row-partitioned slot reads as
 * the single text the editor and the drawing work with.
 *
 * @param lines - The lines to join, in order; an empty list yields ""
 * @returns The joined body, in canonical form
 */
export const joinRichTextLines = (lines: readonly RichText[]): RichText =>
	normalizeRichText(
		lines.flatMap((line, index) =>
			index === 0 ? toRuns(line) : [{ text: "\n" }, ...toRuns(line)],
		),
	);

/**
 * The canonical form of a body of text: empty runs dropped, adjacent runs drawn
 * and marked alike merged, and the whole thing collapsed back to a plain string as
 * soon as nothing is styled or marked. Applied on every write, so one styled text has
 * exactly one representation — which is what keeps doc → state → doc the identity and
 * keeps an unstyled text a plain string forever.
 *
 * @param rich - The body to normalize; already-canonical input is returned as an equal value
 * @returns The canonical form, a plain string whenever no run carries styling or a mark
 */
export const normalizeRichText = (rich: RichText): RichText => {
	if (isString(rich)) {
		return rich;
	}
	const merged: TextRun[] = [];
	for (const run of rich) {
		if (run.text === "") {
			continue;
		}
		const previous = merged[merged.length - 1];
		if (previous !== undefined && isSameTextRunStyle(previous, run)) {
			merged[merged.length - 1] = {
				...previous,
				text: previous.text + run.text,
			};
			continue;
		}
		merged.push({ text: run.text, ...pickDefinedTextRunStyle(run) });
	}
	if (merged.length === 0) {
		return "";
	}
	// A lone unstyled run is the plain string it came from.
	if (merged.length === 1 && !hasTextRunStyle(merged[0])) {
		return merged[0].text;
	}
	return merged;
};

/**
 * Whether two bodies are the same text drawn the same way, whichever form each is
 * held in: they are compared in canonical form, so `"ab"` and `[{ text: "ab" }]`
 * are the same body. What an editor drawing a body compares the incoming one
 * against, to tell the echo of its own edit from a change made elsewhere.
 *
 * @param a - One body
 * @param b - The other; the order does not matter
 * @returns True when the canonical forms hold the same characters cut into the
 *   same runs, each with the same styling and marks
 */
export const isSameRichText = (a: RichText, b: RichText): boolean => {
	const canonicalA = normalizeRichText(a);
	const canonicalB = normalizeRichText(b);
	if (isString(canonicalA) || isString(canonicalB)) {
		return canonicalA === canonicalB;
	}
	return (
		canonicalA.length === canonicalB.length &&
		canonicalA.every(
			(run, index) =>
				run.text === canonicalB[index].text &&
				isSameTextRunStyle(run, canonicalB[index]),
		)
	);
};

/**
 * The part of a body of text between two offsets, styling and marks included.
 *
 * @param rich - The body to cut
 * @param start - First offset kept, in UTF-16 code units; clamped to the text
 * @param end - First offset dropped; an `end` at or before `start` yields `""`
 * @returns The cut piece, in canonical form
 */
export const sliceRichText = (
	rich: RichText,
	start: number,
	end: number,
): RichText => normalizeRichText(sliceRuns(toRuns(rich), start, end));

/**
 * Moves an offset off the middle of a surrogate pair, so a cut never leaves a
 * lone half of a character behind. `direction` decides which way it moves: -1 to
 * the pair's start (for a range's start), +1 past its end (for a range's end).
 */
const alignToCharacterBoundary = (
	plain: string,
	offset: number,
	direction: -1 | 1,
): number => {
	const clamped = Math.min(Math.max(offset, 0), plain.length);
	const isSplitPair =
		clamped > 0 &&
		clamped < plain.length &&
		plain.charCodeAt(clamped - 1) >= 0xd800 &&
		plain.charCodeAt(clamped - 1) <= 0xdbff &&
		plain.charCodeAt(clamped) >= 0xdc00 &&
		plain.charCodeAt(clamped) <= 0xdfff;
	return isSplitPair ? clamped + direction : clamped;
};

/**
 * Restyles the characters between two offsets run by run, leaving the rest of
 * the text as it is: each covered run's styling is replaced by what `mapStyle`
 * makes of it. The operation behind a write that depends on what each run
 * already carries — turning one decoration line on while every run keeps the
 * other — where {@link styleRichTextRange} writes one value over all of them.
 *
 * @param rich - The body to restyle
 * @param start - First restyled offset, in UTF-16 code units; clamped to the text, and moved off the middle of a surrogate pair
 * @param end - First offset past the restyled part; an `end` at or before `start` restyles nothing
 * @param mapStyle - Called once per covered run (a run the range cuts is handed its covered part alone) with that run's own styling and marks, not the slot's; what it returns replaces them whole, so a field it leaves out is unset on that run
 * @returns The restyled body, in canonical form
 */
export const mapRichTextRangeStyle = (
	rich: RichText,
	start: number,
	end: number,
	mapStyle: (runStyle: TextRunStyle) => TextRunStyle,
): RichText => {
	const plain = richTextToPlain(rich);
	const from = alignToCharacterBoundary(plain, start, -1);
	const to = alignToCharacterBoundary(plain, end, 1);
	if (from >= to) {
		return normalizeRichText(rich);
	}
	const runs = toRuns(rich);
	return normalizeRichText([
		...sliceRuns(runs, 0, from),
		...sliceRuns(runs, from, to).map((run) => ({
			text: run.text,
			...pickDefinedTextRunStyle(mapStyle(pickDefinedTextRunStyle(run))),
		})),
		...sliceRuns(runs, to, plain.length),
	]);
};

/**
 * One run's style with a change laid over it: a value replaces the run's, a `null`
 * takes the field off, and an omitted (or `undefined`) one leaves it.
 */
const applyTextRunStyleChange = (
	runStyle: TextRunStyle,
	change: TextRunStyleChange,
): TextRunStyle =>
	Object.fromEntries(
		TEXT_RUN_STYLE_KEYS.flatMap((key) => {
			const value = change[key] === undefined ? runStyle[key] : change[key];
			return value === undefined || value === null ? [] : [[key, value]];
		}),
	);

/**
 * Styles the characters between two offsets, leaving the rest of the text as it
 * is: the operation behind "select a word and make it bold".
 *
 * An omitted field of `style` leaves whatever the covered runs already carry, and
 * `null` takes a mark off them. A typography field is not unset back to the slot's
 * own through here, as with the doc-ops' `setStyle`.
 *
 * @param rich - The body to style
 * @param start - First styled offset, in UTF-16 code units; clamped to the text, and moved off the middle of a surrogate pair
 * @param end - First offset past the styled part; an `end` at or before `start` styles nothing
 * @param style - The fields to set on the covered characters, and the marks to take off them (`null`)
 * @returns The styled body, in canonical form
 */
export const styleRichTextRange = (
	rich: RichText,
	start: number,
	end: number,
	style: TextRunStyleChange,
): RichText =>
	mapRichTextRangeStyle(rich, start, end, (runStyle) =>
		applyTextRunStyleChange(runStyle, style),
	);

/**
 * Which characters {@link styleRichTextMatches} styles, named by the text they
 * hold rather than by offsets: an offset is something a caller would have to
 * count out of the string, and a miscount styles the wrong words without failing.
 */
export type RichTextMatch = {
	/** The characters to style, matched literally against the plain text. */
	match: string;
	/**
	 * Which occurrence to style when the text holds several, counted from 1.
	 * Omitted styles every occurrence.
	 */
	occurrence?: number;
};

/**
 * What {@link styleRichTextMatches} made of a body. The failures carry no message
 * of their own, so each caller words them with whatever names the text (an
 * object id, a cell address).
 */
export type RichTextMatchStyling =
	| {
			kind: "styled";
			/** The body with the requested occurrences styled, in canonical form. */
			styled: RichText;
			/** How many times `match` occurs in the body, at least 1. */
			occurrenceCount: number;
	  }
	| {
			/** `match` is the empty string, which would match everywhere and nowhere. */
			kind: "emptyMatch";
	  }
	| {
			/** `match` does not occur in the body. */
			kind: "notFound";
	  }
	| {
			/** `occurrence` is not one of 1 to `occurrenceCount`. */
			kind: "occurrenceOutOfRange";
			/** How many times `match` does occur in the body, at least 1. */
			occurrenceCount: number;
	  };

/** The offsets the occurrences of `match` start at, without overlap, left to right. */
const findMatchOffsets = (plain: string, match: string): number[] => {
	const offsets: number[] = [];
	for (
		let found = plain.indexOf(match);
		found !== -1;
		found = plain.indexOf(match, found + match.length)
	) {
		offsets.push(found);
	}
	return offsets;
};

/**
 * Styles the characters of a body that read as a given text, leaving the rest of
 * it as it is: {@link styleRichTextRange} with the range found by its contents.
 *
 * Occurrences are found in the plain text left to right without overlapping, so
 * "aa" occurs twice in "aaaa" and not three times.
 *
 * @param rich - The body to style; not modified
 * @param target - The text to look for, and which of its occurrences to style
 * @param style - The fields to set on the matched characters; an omitted field leaves what the runs already carry and `null` takes a mark off, as in {@link styleRichTextRange}
 * @returns `kind: "styled"` with the new body, or the reason nothing was styled: an empty `match`, a `match` the body does not contain, or an `occurrence` that is not an integer from 1 to the count found (the count comes with it)
 */
export const styleRichTextMatches = (
	rich: RichText,
	target: RichTextMatch,
	style: TextRunStyleChange,
): RichTextMatchStyling => {
	if (target.match === "") {
		return { kind: "emptyMatch" };
	}
	const offsets = findMatchOffsets(richTextToPlain(rich), target.match);
	if (offsets.length === 0) {
		return { kind: "notFound" };
	}
	const { occurrence } = target;
	if (
		occurrence !== undefined &&
		(!Number.isInteger(occurrence) ||
			occurrence < 1 ||
			occurrence > offsets.length)
	) {
		return { kind: "occurrenceOutOfRange", occurrenceCount: offsets.length };
	}
	const styledOffsets =
		occurrence === undefined ? offsets : [offsets[occurrence - 1]];
	// Last one first, so the offsets still ahead of it hold.
	const styled = [...styledOffsets]
		.reverse()
		.reduce(
			(body, offset) =>
				styleRichTextRange(body, offset, offset + target.match.length, style),
			rich,
		);
	return { kind: "styled", styled, occurrenceCount: offsets.length };
};

/**
 * The styling every character of a range shares: a field carries a value only
 * when all of them are drawn with the same one, and is `undefined` when the range
 * mixes two — which is what a format toggle reads to decide whether pressing it
 * turns the styling on or off, and what a "mixed" indicator shows.
 *
 * Each character's value is its run's, falling back to `base`, so a range of
 * unstyled text reads back as the slot's own styling rather than as nothing. A mark
 * has no slot value to fall back to, so it is read off the runs alone.
 *
 * @param rich - The body to read
 * @param start - First offset read, in UTF-16 code units; clamped to the text
 * @param end - First offset past the range; an empty range reads the slot's own styling
 * @param base - The slot's styling, which a run that sets no value is drawn with
 * @returns One value per field, or `undefined` for a field the range is not uniform in, a mark on part of it included
 */
export const readRichTextRangeStyle = (
	rich: RichText,
	start: number,
	end: number,
	base: InlineTextStyle,
): TextRunStyle => {
	const covered = sliceRuns(toRuns(rich), start, end);
	const baseStyle: TextRunStyle = pickDefinedInlineTextStyle(base);
	if (covered.length === 0) {
		return baseStyle;
	}
	const shared: Record<string, unknown> = {};
	for (const key of TEXT_RUN_STYLE_KEYS) {
		const first = covered[0][key] ?? baseStyle[key];
		const isUniform = covered.every(
			(run) => (run[key] ?? baseStyle[key]) === first,
		);
		if (isUniform && first !== undefined) {
			shared[key] = first;
		}
	}
	return shared;
};

/**
 * The link the characters an edit put in belong to. A URL is not carried on by
 * proximity, as styling is: characters typed beside a link are not what it points
 * at, so they join it only when they are inside it — both neighbors link to the same
 * URL — or when they replaced characters of that one link with some of it left on
 * either side.
 *
 * @param removed - The runs the edit took out, in order; empty for a pure insertion
 * @param before - The run the inserted characters follow, if any is left
 * @param after - The run they are followed by, if any is left
 */
const resolveInsertedLink = (
	removed: readonly TextRun[],
	before: TextRun | undefined,
	after: TextRun | undefined,
): string | undefined => {
	if (removed.length === 0) {
		return before?.link === after?.link ? before?.link : undefined;
	}
	const { link } = removed[0];
	return removed.every((run) => run.link === link) &&
		(before?.link === link || after?.link === link)
		? link
		: undefined;
};

/**
 * Carries the styling of an edited text over to its new content. The editing
 * side hands back the whole text as one plain string (an edit reads back as
 * characters, not as runs), so what changed is recovered by matching the unchanged head and
 * tail: everything outside the changed part keeps the styling it had, and the
 * inserted characters take the styling the browser draws them with — an edit
 * that replaced a stretch (select-and-type) continues the styling that stretch
 * began with, a pure insertion the character before it (the behavior of typing
 * at the end of a bold word). The exception is a link, which inserted characters
 * take on only as part of it (resolveInsertedLink).
 *
 * This is deliberately a heuristic on the *result*, not a record of the edit:
 * two edits that produce the same string are remapped the same way. It is exact
 * for the ordinary cases (typing, deleting, pasting into one place) and is what
 * every write goes through, so styling cannot drift away from the text.
 *
 * @param previous - The body before the edit, whose styling is carried over
 * @param nextPlain - The whole edited text
 * @returns The edited text with the previous styling on the characters it kept, in canonical form
 */
export const remapRichText = (
	previous: RichText,
	nextPlain: string,
): RichText => {
	// Nothing was styled, so nothing can be carried over.
	if (isString(previous)) {
		return nextPlain;
	}
	const previousPlain = richTextToPlain(previous);
	if (previousPlain === nextPlain) {
		return normalizeRichText(previous);
	}

	const maxCommon = Math.min(previousPlain.length, nextPlain.length);
	let head = 0;
	while (head < maxCommon && previousPlain[head] === nextPlain[head]) {
		head += 1;
	}
	let tail = 0;
	while (
		tail < maxCommon - head &&
		previousPlain[previousPlain.length - 1 - tail] ===
			nextPlain[nextPlain.length - 1 - tail]
	) {
		tail += 1;
	}

	const runs = toRuns(previous);
	const keptHead = sliceRuns(runs, 0, head);
	const keptTail = sliceRuns(
		runs,
		previousPlain.length - tail,
		previousPlain.length,
	);
	const removed = sliceRuns(runs, head, previousPlain.length - tail);
	const inserted = nextPlain.slice(head, nextPlain.length - tail);
	const runBefore = keptHead[keptHead.length - 1];
	const runAfter = keptTail[0];
	// Text typed over a selection is drawn by the browser with the styling the
	// replaced stretch began with, so that styling is what carries over — without
	// it, typing over a just-bolded selection would silently commit unstyled (the
	// surface extends the bold span, which the markup check cannot tell apart).
	// A pure insertion continues the run it was typed into; at the very start of
	// the text there is nothing before it, so it takes what follows instead.
	const styleSource = removed[0] ?? runBefore ?? runAfter ?? {};
	return normalizeRichText([
		...keptHead,
		...(inserted === ""
			? []
			: [
					{
						text: inserted,
						...pickDefinedTextRunStyle({
							...styleSource,
							link: resolveInsertedLink(removed, runBefore, runAfter),
						}),
					},
				]),
		...keptTail,
	]);
};
