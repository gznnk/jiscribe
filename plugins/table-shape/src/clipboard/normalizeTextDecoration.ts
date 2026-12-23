/** The decoration lines a cell may carry, in the order TextEmphasisStyle calls canonical (underline first). */
const DECORATION_LINES = ["underline", "line-through"] as const;

/**
 * The decoration lines a `text-decoration` value names, written in canonical
 * order, for both ways the clipboard's HTML goes (formatTableHtml,
 * resolveTableHtmlCellStyle).
 *
 * @param value - A cell's `textDecoration` or a CSS `text-decoration(-line)` value; tokens are compared in lower case, others (`solid`, a color) ignored
 * @returns `"underline"`, `"line-through"` or `"underline line-through"`; undefined for undefined, `"none"` and a value naming neither line
 */
export const normalizeTextDecoration = (
	value: string | undefined,
): string | undefined => {
	if (value === undefined) {
		return undefined;
	}
	const tokens = value.toLowerCase().split(/\s+/);
	const lines = DECORATION_LINES.filter((line) => tokens.includes(line));
	return lines.length === 0 ? undefined : lines.join(" ");
};
