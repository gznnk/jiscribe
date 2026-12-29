import { isString } from "@jiscribe/basic-validators";

import type { InlineTextStyle } from "./InlineTextStyle";
import {
	hasValidInlineTextStyle,
	TEXT_INLINE_STYLE_KEYS,
} from "./InlineTextStyle";
import { exhaustiveKeysOf } from "../../utils/exhaustiveKeys";

/**
 * What a stretch of characters is marked as, beside the typography it is drawn
 * with. Only a run carries these: unlike InlineTextStyle, a slot or a shape has no
 * counterpart for a run to override, so marking a whole text is a run covering it.
 */
export type TextRunMarks = {
	/**
	 * The URL the characters open, absolute and `http:` / `https:` / `mailto:`
	 * alone (isTextLinkUrl).
	 */
	link?: string;
	/**
	 * CSS color painted behind the characters. `"auto"` is not one: the theme gives
	 * a foreground color, not one to paint behind it.
	 */
	highlight?: string;
	/**
	 * Inline code, drawn in the monospace family unless the run sets a `fontFamily`
	 * (resolveRunFontFamily). Left out rather than `false` where the characters are
	 * not code, there being nothing for a `false` to override.
	 */
	code?: true;
};

/** Field names of the marks, in the order a run declares them. */
export const TEXT_RUN_MARK_KEYS = exhaustiveKeysOf<TextRunMarks>()([
	"link",
	"highlight",
	"code",
] as const);

/**
 * Everything one run may carry beside its characters: the typography it overrides
 * and its marks. What cutting, joining and restyling a text carries along.
 */
export type TextRunStyle = InlineTextStyle & TextRunMarks;

/** Field names of a run's style, the typography before the marks. */
export const TEXT_RUN_STYLE_KEYS = exhaustiveKeysOf<TextRunStyle>()([
	...TEXT_INLINE_STYLE_KEYS,
	...TEXT_RUN_MARK_KEYS,
] as const);

/**
 * What restyling a stretch of characters asks for: a field given is set, a mark
 * given as `null` is taken off, and a field left out stays as each run has it.
 * Only a mark can be taken off — a typography field goes back to the slot's by
 * setting it on the whole text.
 */
export type TextRunStyleChange = InlineTextStyle & {
	[Key in keyof TextRunMarks]?: TextRunMarks[Key] | null;
};

/**
 * Structural check of the style fields of one run, the marks included.
 *
 * @param value - The object carrying the fields; each is checked only when present.
 *   `link` and `highlight` are only checked as strings, as the colors of
 *   hasValidInlineTextStyle are: whether one may be opened (isTextLinkUrl) or
 *   painted is its boundary's to ask. `code` passes as `true` alone
 * @returns True when every present style field has its declared type
 */
export const hasValidTextRunStyle = (
	value: Record<string, unknown>,
): boolean => {
	if (value.link !== undefined && !isString(value.link)) {
		return false;
	}
	if (value.highlight !== undefined && !isString(value.highlight)) {
		return false;
	}
	if (value.code !== undefined && value.code !== true) {
		return false;
	}
	return hasValidInlineTextStyle(value);
};

/** Whether any style field is set, i.e. whether the run differs from the slot at all. */
export const hasTextRunStyle = (style: TextRunStyle): boolean =>
	TEXT_RUN_STYLE_KEYS.some((key) => style[key] !== undefined);

/**
 * Whether two runs are drawn and marked identically, and so may be merged into one.
 *
 * @param a - One run, or its style alone; `text` is not compared
 * @param b - The other; the order does not matter
 * @returns True when every style field is the same, one absent and one `undefined`
 *   counting as the same
 */
export const isSameTextRunStyle = (a: TextRunStyle, b: TextRunStyle): boolean =>
	TEXT_RUN_STYLE_KEYS.every((key) => a[key] === b[key]);
