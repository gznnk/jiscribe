import type { TableCell } from "../schema/TableDoc";

/** CSS declarations as read off one source: property name (lower case, e.g. `background-color`) to value. */
export type CssDeclarations = Readonly<Record<string, string>>;

/** One `<td>` / `<th>` of pasted HTML, as readTableHtmlGrid hands it to the pure layer. */
export type TableHtmlCell = {
	/** Columns the cell spans, as the element reports it: at least 1 for a well-formed one; below 1 reads as 1. */
	colSpan: number;
	/** Rows the cell spans; 0 stands for "to the last row", as in HTML. */
	rowSpan: number;
	/**
	 * Every source of the cell's declarations, lowest priority first: the
	 * cell's class rules, its `style`, then each element wrapping its whole
	 * content from the outermost in (resolveTableHtmlCellStyle).
	 */
	declarations: readonly CssDeclarations[];
};

/** The cell formatting a paste reads out of HTML: laid over the cell it lands on, an omitted field leaving the cell's own. */
export type TableCellStyleOverlay = Pick<
	TableCell,
	| "fill"
	| "fontWeight"
	| "fontStyle"
	| "textDecoration"
	| "fontColor"
	| "textAlign"
>;
