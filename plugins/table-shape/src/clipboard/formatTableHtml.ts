import { AUTO_COLOR } from "@jiscribe/canvas-sdk/doc";
import type { InlineTextStyle, RichText } from "@jiscribe/canvas-sdk/doc";

import { normalizeTextDecoration } from "./normalizeTextDecoration";
import type { TableCell } from "../schema/TableDoc";
import { UNFILLED_CELL_FILL } from "../schema/TableDoc";

/**
 * A line break inside a cell. Excel reads a bare `<br>` as the end of a row and
 * spreads the text over cells below; the `mso-data-placement` keeps it in one.
 */
const CELL_LINE_BREAK = '<br style="mso-data-placement:same-cell">';

const escapeHtml = (value: string): string =>
	value
		.replaceAll("&", "&amp;")
		.replaceAll("<", "&lt;")
		.replaceAll(">", "&gt;")
		.replaceAll('"', "&quot;")
		.replaceAll("'", "&#39;");

/** A color worth writing: set, and neither following the theme nor see-through. */
const isWrittenColor = (value: string | undefined): value is string =>
	value !== undefined && value !== AUTO_COLOR && value !== UNFILLED_CELL_FILL;

/** The declarations the inline typography makes, in the order they are written. */
const collectInlineDeclarations = (
	style: InlineTextStyle,
): [string, string][] => {
	const declarations: [string, string][] = [];
	if (style.fontWeight !== undefined) {
		declarations.push(["font-weight", style.fontWeight]);
	}
	if (style.fontStyle !== undefined) {
		declarations.push(["font-style", style.fontStyle]);
	}
	const decoration = normalizeTextDecoration(style.textDecoration);
	if (decoration !== undefined) {
		declarations.push(["text-decoration", decoration]);
	}
	if (isWrittenColor(style.fontColor)) {
		declarations.push(["color", style.fontColor]);
	}
	return declarations;
};

/** ` style="…"` for the declarations, or `""` for none. */
const formatStyleAttribute = (declarations: [string, string][]): string =>
	declarations.length === 0
		? ""
		: ` style="${escapeHtml(
				declarations
					.map(([property, value]) => `${property}:${value}`)
					.join(";"),
			)}"`;

const formatText = (text: string): string =>
	escapeHtml(text).replaceAll("\n", CELL_LINE_BREAK);

/** A cell's text, each styled run in a `<span>` of its own. */
const formatRichText = (text: RichText): string =>
	typeof text === "string"
		? formatText(text)
		: text
				.map((run) => {
					const attribute = formatStyleAttribute(
						collectInlineDeclarations(run),
					);
					return attribute === ""
						? formatText(run.text)
						: `<span${attribute}>${formatText(run.text)}</span>`;
				})
				.join("");

/**
 * A block of cells as the HTML table spreadsheets read off the clipboard's
 * text/html: one `<td>` a cell, styled inline with its fill (the table's
 * where the cell paints none of its own), weight, style, decoration, color and
 * alignment, and each styled run of its text in a `<span>`. A value left unset,
 * following the theme (`"auto"`) or see-through is not written, the
 * application's own default standing in for it. Line breaks stay inside the
 * cell (`mso-data-placement`); text and values are escaped.
 *
 * @param cells - One array per row, the cells as the table holds them
 * @param tableFill - The table's own fill, painted under cells with no fill or a `"transparent"` one
 * @returns The markup, a `<meta charset>` and one `<table>`
 */
export const formatTableHtml = (
	cells: readonly (readonly TableCell[])[],
	tableFill: string | undefined,
): string => {
	const rows = cells.map((rowCells) => {
		const columns = rowCells.map((cell) => {
			const declarations: [string, string][] = [];
			const fill =
				cell.fill === undefined || cell.fill === UNFILLED_CELL_FILL
					? tableFill
					: cell.fill;
			if (isWrittenColor(fill)) {
				declarations.push(["background-color", fill]);
			}
			declarations.push(...collectInlineDeclarations(cell));
			if (cell.textAlign !== undefined) {
				declarations.push(["text-align", cell.textAlign]);
			}
			return `<td${formatStyleAttribute(declarations)}>${formatRichText(cell.text)}</td>`;
		});
		return `<tr>${columns.join("")}</tr>`;
	});
	return `<meta charset="utf-8"><table>${rows.join("")}</table>`;
};
