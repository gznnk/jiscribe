import { TABLE_PASTE_LIMITS } from "./tablePasteLimits";

/** Where the field starting at `start` ends unquoted: the next tab or line break, or the end of the text. */
const findFieldEnd = (text: string, start: number): number => {
	for (let index = start; index < text.length; index++) {
		if (text[index] === "\t" || text[index] === "\n") {
			return index;
		}
	}
	return text.length;
};

/**
 * Reads the field starting at `start` (a `"`) as Excel writes a quoted one:
 * `""` inside is one `"`, and anything after the closing quote up to the next
 * delimiter is kept as written.
 *
 * @returns The value and where it ends, or null when the quote never closes
 */
const readQuotedField = (
	text: string,
	start: number,
): { value: string; end: number } | null => {
	let value = "";
	let index = start + 1;
	while (index < text.length) {
		const quoteIndex = text.indexOf('"', index);
		if (quoteIndex < 0) {
			return null;
		}
		value += text.slice(index, quoteIndex);
		if (text[quoteIndex + 1] === '"') {
			value += '"';
			index = quoteIndex + 2;
			continue;
		}
		const end = findFieldEnd(text, quoteIndex + 1);
		return { value: value + text.slice(quoteIndex + 1, end), end };
	}
	return null;
};

/**
 * Tab-separated values as Excel and spreadsheets put them on the clipboard,
 * read into a block of cell texts: tabs between cells, `\n` or `\r\n` between
 * rows, one line break at the end ignored. A field that starts with `"` is read
 * as quoted, holding tabs and line breaks and with `""` standing for `"`; one
 * whose quote never closes is read as written. A line break inside a quoted
 * field comes back as `\n`.
 *
 * @param text - The clipboard's text/plain as the OS gave it
 * @returns One array per row, one text per cell, rows as long as the text made them (not padded); `[[""]]` for `""`. Null as soon as the rows, the columns of a row or the cells read pass TABLE_PASTE_LIMITS, the rest left unread
 */
export const parseTableTsv = (text: string): string[][] | null => {
	const normalized = text.replaceAll("\r\n", "\n");
	const body = normalized.endsWith("\n") ? normalized.slice(0, -1) : normalized;
	const rows: string[][] = [];
	let rowValues: string[] = [];
	rows.push(rowValues);
	let cellCount = 0;
	let start = 0;
	for (;;) {
		const quoted = body[start] === '"' ? readQuotedField(body, start) : null;
		const end = quoted?.end ?? findFieldEnd(body, start);
		rowValues.push(quoted?.value ?? body.slice(start, end));
		cellCount++;
		if (
			rowValues.length > TABLE_PASTE_LIMITS.columnCount ||
			cellCount > TABLE_PASTE_LIMITS.cellCount
		) {
			return null;
		}
		if (end >= body.length) {
			return rows;
		}
		if (body[end] === "\n") {
			rowValues = [];
			rows.push(rowValues);
			if (rows.length > TABLE_PASTE_LIMITS.rowCount) {
				return null;
			}
		}
		start = end + 1;
	}
};
