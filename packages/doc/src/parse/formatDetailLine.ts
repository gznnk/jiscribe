/** Longest line given back, in UTF-16 units. */
const MAX_DETAIL_LINE_LENGTH = 300;

const cutText = (text: string): string => {
	if (text.length <= MAX_DETAIL_LINE_LENGTH) {
		return text;
	}
	// Joined anew from its characters: a bare slice keeps the whole text it was cut
	// from in memory for as long as it lives.
	const characters = Array.from(text.slice(0, MAX_DETAIL_LINE_LENGTH - 1));
	if (/^[\uD800-\uDBFF]$/.test(characters[characters.length - 1])) {
		characters.pop();
	}
	return `${characters.join("")}…`;
};

/**
 * Makes a text one line of a list shown to a person, whatever the text is made of:
 * a key name out of a file or an exception's message may be any length and hold
 * line breaks.
 *
 * @param text - What the line says. Past 300 characters it is cut and ends in "…",
 *   that one included in the 300; no surrogate pair is cut in half
 * @returns The text on one line, each run of line breaks in it a single space
 */
export const formatDetailLine = (text: string): string =>
	cutText(text).replace(/[\r\n]+/g, " ");
