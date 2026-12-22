/**
 * The characters a text may hold for a longer stretch of it never to measure
 * narrower than a shorter one from the same start, under every measurement the
 * layout is offered (canvas `measureText`, fontkit's layout). That is what lets a
 * line's break be searched for rather than scanned to; adding a range means
 * showing the property holds for it under both. Basic Multilingual Plane only, so
 * a surrogate — an emoji, an astral ideograph — never matches, and no combining
 * mark, joiner, variation selector or bidi control is in it.
 */
const MONOTONE_WIDTH_TEXT_PATTERN = new RegExp(
	`^[${[
		"\\t\\x20-\\x7E", // ASCII
		"\\xA0-\\u024F", // Latin-1, Latin Extended-A and -B
		"\\u0370-\\u03FF\\u1F00-\\u1FFF", // Greek, Greek Extended
		"\\u0400-\\u0482\\u048A-\\u052F", // Cyrillic, its combining marks left out
		"\\u1E00-\\u1EFF", // Latin Extended Additional
		"\\u2010-\\u2027\\u2030-\\u205E", // General Punctuation, invisible and bidi controls left out
		"\\u20A0-\\u20C0\\u2100-\\u218B\\u2190-\\u22FF", // currency, letterlike, number forms, arrows, math
		"\\u2460-\\u24FF\\u2500-\\u25FF", // enclosed alphanumerics, box drawing, geometric shapes
		"\\u3000-\\u3029\\u3031-\\u303C", // CJK symbols and punctuation, tone marks and emoji-capable marks left out
		"\\u3041-\\u3096\\u309B-\\u30FF\\u31F0-\\u31FF", // kana, the combining sound marks left out
		"\\u3400-\\u4DBF\\u4E00-\\u9FFF\\uF900-\\uFAFF", // Han
		"\\uAC00-\\uD7A3", // precomposed Hangul syllables
		"\\uFF01-\\uFF9F\\uFFE0-\\uFFE6", // fullwidth and halfwidth forms
	].join("")}]*$`,
);

/**
 * Whether every character of `text` is one whose shaping never makes a longer
 * stretch measure narrower ({@link MONOTONE_WIDTH_TEXT_PATTERN}).
 *
 * @param text - The text of one authored line; an empty string is monotone
 */
export const isMonotoneWidthText = (text: string): boolean =>
	MONOTONE_WIDTH_TEXT_PATTERN.test(text);
