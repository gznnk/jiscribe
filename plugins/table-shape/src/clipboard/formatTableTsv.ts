/** A value Excel encloses in quotes when it writes one: holding a line break, a tab or a quote. */
const NEEDS_QUOTES = /[\t\n\r"]/;

/**
 * A block of cell texts as tab-separated values, the way Excel writes them to
 * the clipboard: tabs between cells, `\n` between rows, and a value holding a
 * line break, a tab or a `"` enclosed in quotes with each `"` doubled. No line
 * break follows the last row.
 *
 * @param values - One array per row, one plain text per cell
 * @returns The text; `""` for one empty cell
 */
export const formatTableTsv = (
	values: readonly (readonly string[])[],
): string =>
	values
		.map((rowValues) =>
			rowValues
				.map((value) =>
					NEEDS_QUOTES.test(value) ? `"${value.replaceAll('"', '""')}"` : value,
				)
				.join("\t"),
		)
		.join("\n");
