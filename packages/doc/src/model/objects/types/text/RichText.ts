import { isObject, isString } from "@jiscribe/basic-validators";

import type { TextRunStyle } from "./TextRunMarks";
import { hasValidTextRunStyle, TEXT_RUN_STYLE_KEYS } from "./TextRunMarks";
import { exhaustiveKeysOf } from "../../utils/exhaustiveKeys";

/**
 * One stretch of characters drawn with the same typography and carrying the same
 * marks — the piece a body of text is styled in. What the run leaves unset is drawn
 * with the slot's own styling, so a run holds the difference and not the whole style.
 */
export type TextRun = TextRunStyle & {
	/**
	 * The run's characters. A "\n" in it is an authored newline like any other:
	 * runs partition the text, they do not partition it into lines.
	 */
	text: string;
};

/**
 * Field names one run may carry: its characters, the inline half of a slot's
 * typography, and the marks, which a slot has no counterpart of. Nothing that places
 * the whole block is here — a run covers part of a text and has nowhere to place it
 * (TEXT_BLOCK_STYLE_KEYS stays on the slot).
 */
export const TEXT_RUN_KEYS = exhaustiveKeysOf<TextRun>()([
	"text",
	...TEXT_RUN_STYLE_KEYS,
] as const);

/**
 * Field names one run of a paragraph's text (`features.text: "paragraph"`) may
 * carry: {@link TEXT_RUN_KEYS} without `fontSize` and `fontFamily`, which the
 * paragraph's `kind` decides for the whole of its text.
 */
export const PARAGRAPH_TEXT_RUN_KEYS = Object.freeze(
	TEXT_RUN_KEYS.filter((key) => key !== "fontSize" && key !== "fontFamily"),
);

/**
 * One body of text: a plain string when all of it is drawn with the slot's own
 * typography, a list of runs when parts of it are not. Both forms hold the same
 * characters (`richTextToPlain` is the bridge), and the plain string is the
 * canonical form whenever no run carries styling or a mark (`normalizeRichText`) —
 * so a text nobody styled is stored exactly as it was before runs existed, and
 * an unstyled document never grows an array.
 *
 * Offsets into a rich text are UTF-16 code units, the unit `String.length` and a
 * textarea's `selectionStart` already count in.
 */
export type RichText = string | TextRun[];

/**
 * Type guard for one run.
 *
 * @param value - Value to check; a bare string is rejected (it is a whole body, not a run)
 * @returns True when `text` is a string and every present style field has its declared type
 */
export const isTextRun = (value: unknown): value is TextRun =>
	isObject(value) && isString(value.text) && hasValidTextRunStyle(value);

/**
 * Type guard for one body of text.
 *
 * @param value - Value to check; `[]` passes as an empty run list, which is also
 *   how an empty row list reads — the slot's declared content decides which
 *   (TextSlot)
 * @returns True for a string, or for an array whose every entry is a run
 */
export const isRichText = (value: unknown): value is RichText =>
	isString(value) || (Array.isArray(value) && value.every(isTextRun));

/**
 * Whether a body is styled per range, i.e. whether it is drawn as runs rather
 * than as one uniformly styled string. Answers it for any slot content, so it
 * also tells a body apart from a row list (whose entries are strings).
 *
 * @param value - Any slot content; `[]` is not a styled body (normalization never
 *   leaves one, and an empty array is the empty row list)
 * @returns True for a non-empty array of runs
 */
export const isStyledRichText = (value: unknown): value is TextRun[] =>
	Array.isArray(value) && value.length > 0 && value.every(isTextRun);
