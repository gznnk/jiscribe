import {
	type IsUsableColor,
	resolveTableHtmlCellStyle,
} from "./resolveTableHtmlCellStyle";
import type {
	CssDeclarations,
	TableCellStyleOverlay,
	TableHtmlCell,
} from "./TableHtmlGrid";
import { TABLE_PASTE_LIMITS } from "./tablePasteLimits";

/**
 * One position of an expanded grid: the declarations of the cell whose
 * upper-left corner it is, null for one a span covers, undefined for none.
 */
type ExpandedPosition = readonly CssDeclarations[] | null | undefined;

/** A span as HTML reads it: below 1 is 1 (a rowspan of 0, "to the last row", aside). */
const toSpan = (span: number): number =>
	Number.isFinite(span) && span >= 1 ? Math.floor(span) : 1;

/** The rows a cell spans from `row`, a rowspan of 0 and one past the end both running to the last row. */
const clampRowSpan = (cell: TableHtmlCell, row: number, rowCount: number) =>
	cell.rowSpan === 0
		? rowCount - row
		: Math.min(toSpan(cell.rowSpan), rowCount - row);

/**
 * Whether a grid could stay within TABLE_PASTE_LIMITS once expanded, judged
 * before expanding it: its rows, the columns each row's own spans add up to,
 * and the positions all the spans cover together.
 */
const isWithinLimitsBeforeExpanding = (
	rows: readonly (readonly TableHtmlCell[])[],
): boolean => {
	if (rows.length > TABLE_PASTE_LIMITS.rowCount) {
		return false;
	}
	let coveredCount = 0;
	for (let row = 0; row < rows.length; row++) {
		let columnCount = 0;
		for (const cell of rows[row]) {
			const colSpan = toSpan(cell.colSpan);
			columnCount += colSpan;
			coveredCount += colSpan * clampRowSpan(cell, row, rows.length);
		}
		if (
			columnCount > TABLE_PASTE_LIMITS.columnCount ||
			coveredCount > TABLE_PASTE_LIMITS.cellCount
		) {
			return false;
		}
	}
	return true;
};

/**
 * Lays the cells of pasted HTML out on a grid as a table draws them: a cell
 * spanning rows or columns gives its declarations to its upper-left position
 * and none to the rest, and a later cell moves right past a position a span
 * from above holds. A grid that would pass TABLE_PASTE_LIMITS is given up on
 * before it is laid out, or as soon as a span from above pushes a row past the
 * columns allowed.
 *
 * @param rows - The cells row by row, as readTableHtmlGrid reads them
 * @returns The positions row by row, rows only as long as their last position (not padded); null past TABLE_PASTE_LIMITS
 */
export const expandTableHtmlGrid = (
	rows: readonly (readonly TableHtmlCell[])[],
): ExpandedPosition[][] | null => {
	if (!isWithinLimitsBeforeExpanding(rows)) {
		return null;
	}
	const grid: ExpandedPosition[][] = rows.map(() => []);
	for (let row = 0; row < rows.length; row++) {
		let column = 0;
		for (const cell of rows[row]) {
			while (grid[row][column] !== undefined) {
				column++;
			}
			const colSpan = toSpan(cell.colSpan);
			if (column + colSpan > TABLE_PASTE_LIMITS.columnCount) {
				return null;
			}
			const rowSpan = clampRowSpan(cell, row, rows.length);
			for (let rowOffset = 0; rowOffset < rowSpan; rowOffset++) {
				for (let columnOffset = 0; columnOffset < colSpan; columnOffset++) {
					grid[row + rowOffset][column + columnOffset] =
						rowOffset === 0 && columnOffset === 0 ? cell.declarations : null;
				}
			}
			column += colSpan;
		}
	}
	const columnCount = Math.max(0, ...grid.map((gridRow) => gridRow.length));
	return grid.length * columnCount > TABLE_PASTE_LIMITS.cellCount ? null : grid;
};

/**
 * The formatting pasted HTML gives each cell of the tab-separated text pasted
 * beside it, or null when the two do not describe the same block: a different
 * number of rows, or the widest row of the expanded HTML (expandTableHtmlGrid)
 * not as wide as the widest row of the text. A row of text shorter than the
 * widest takes the HTML from the left; an HTML position past its end is not
 * used, and a text cell with no HTML position, or one a span covers, takes `{}`.
 *
 * @param rows - The cells of the HTML row by row (readTableHtmlGrid)
 * @param texts - The text as parseTableTsv read it, rows not padded
 * @param isUsableColor - Handed to resolveTableHtmlCellStyle
 * @returns One overlay per text cell, shaped as `texts`; null for a mismatch or a grid past TABLE_PASTE_LIMITS
 */
export const matchTableHtmlStyles = (
	rows: readonly (readonly TableHtmlCell[])[],
	texts: readonly (readonly string[])[],
	isUsableColor: IsUsableColor,
): TableCellStyleOverlay[][] | null => {
	const grid = expandTableHtmlGrid(rows);
	if (grid === null || grid.length !== texts.length) {
		return null;
	}
	const gridColumnCount = Math.max(0, ...grid.map((gridRow) => gridRow.length));
	const textColumnCount = Math.max(
		0,
		...texts.map((textRow) => textRow.length),
	);
	if (gridColumnCount !== textColumnCount) {
		return null;
	}
	return texts.map((textRow, row) =>
		textRow.map((_text, column) => {
			const declarations = grid[row][column];
			return declarations === null || declarations === undefined
				? {}
				: resolveTableHtmlCellStyle(declarations, isUsableColor);
		}),
	);
};
