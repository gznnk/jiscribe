import type {
	ObjectPartPasteContent,
	ObjectPartPick,
	ObjectPartRange,
} from "@jiscribe/canvas-sdk";
import { TEXT_SLOT_PART_KIND } from "@jiscribe/canvas-sdk";

import { matchTableHtmlStyles } from "./matchTableHtmlStyles";
import { parseTableTsv } from "./parseTableTsv";
import { isSupportedCssColor, readTableHtmlGrid } from "./readTableHtmlGrid";
import type { TableCellStyleOverlay } from "./TableHtmlGrid";
import { TABLE_PASTE_LIMITS } from "./tablePasteLimits";
import { appendTableGridTracks } from "../grid/appendTableGridTracks";
import { collectTableCellRange } from "../grid/collectTableCellRange";
import { readTableCellRect } from "../grid/readTableCellRect";
import { resolveTableCell } from "../grid/resolveTableCell";
import { tableCellTextSlotId } from "../schema/TableDoc";
import type { TableCell } from "../schema/TableDoc";
import { isTableCell } from "../state/isTableCell";
import type { TableState } from "../state/TableState";
import { isValidTableState } from "../state/validateTableState";

/**
 * One pasted value: a whole cell from a table's copy, or text written into the
 * cell it lands on, with the formatting pasted HTML laid over that cell's own.
 */
type PastedValue =
	{ cell: TableCell } | { text: string; style?: TableCellStyleOverlay };

/** What a paste writes into a table: a table's `copy` and a paste of text answer alike. */
type PasteResult = { object: TableState; pickedRanges?: ObjectPartRange[] };

/**
 * The cells a table's copy put in `data` (copyTableCells), or null for anything
 * else: not a non-empty rectangle of cells, or one past TABLE_PASTE_LIMITS.
 */
const readCopiedCells = (data: unknown): TableCell[][] | null => {
	if (!Array.isArray(data) || data.length === 0) {
		return null;
	}
	const rows: unknown[] = data;
	const firstRow: unknown = rows[0];
	if (!Array.isArray(firstRow)) {
		return null;
	}
	const columnCount = firstRow.length;
	if (
		columnCount === 0 ||
		rows.length > TABLE_PASTE_LIMITS.rowCount ||
		columnCount > TABLE_PASTE_LIMITS.columnCount ||
		rows.length * columnCount > TABLE_PASTE_LIMITS.cellCount
	) {
		return null;
	}
	const isCellRow = (row: unknown): row is TableCell[] =>
		Array.isArray(row) && row.length === columnCount && row.every(isTableCell);
	return rows.every(isCellRow) ? rows : null;
};

/**
 * A pasted value written into the cell it lands on: a copied cell replaces it;
 * text keeps its styling, under whatever formatting came with the text.
 */
const writePastedValue = (value: PastedValue, cell: TableCell): TableCell =>
	"cell" in value ? value.cell : { ...cell, ...value.style, text: value.text };

const toTextValues = (texts: readonly (readonly string[])[]): PastedValue[][] =>
	texts.map((row) => row.map((text) => ({ text })));

/**
 * The pasted texts with the formatting the clipboard's HTML gives each
 * (matchTableHtmlStyles), or null when the HTML gives none: it does not parse
 * into a table matching the text, or the browser cannot parse it.
 */
const readStyledTexts = (
	html: string,
	texts: readonly (readonly string[])[],
): PastedValue[][] | null => {
	const rows = readTableHtmlGrid(html);
	const styles =
		rows === null
			? null
			: matchTableHtmlStyles(rows, texts, isSupportedCssColor);
	return styles === null
		? null
		: texts.map((row, rowIndex) =>
				row.map((text, columnIndex) => ({
					text,
					style: styles[rowIndex][columnIndex],
				})),
			);
};

/** Whether a table grown to these counts stays inside TABLE_PASTE_LIMITS. */
const isWithinPasteLimits = (rowCount: number, columnCount: number): boolean =>
	rowCount <= TABLE_PASTE_LIMITS.rowCount &&
	columnCount <= TABLE_PASTE_LIMITS.columnCount &&
	rowCount * columnCount <= TABLE_PASTE_LIMITS.cellCount;

/**
 * Writes a block of pasted values into the table at the pick: one value into
 * every picked cell, or the block from the upper-left cell of the active range
 * on, with rows and columns appended for what runs past the table.
 */
const writePastedBlock = (
	table: TableState,
	pick: ObjectPartPick,
	block: readonly (readonly PastedValue[])[],
): PasteResult | null => {
	const blockRowCount = block.length;
	const blockColumnCount = Math.max(
		...block.map((blockRow) => blockRow.length),
	);
	if (
		blockRowCount === 1 &&
		blockColumnCount === 1 &&
		pick.partIds.length > 1
	) {
		const text = { ...table.text };
		for (const cellId of pick.partIds) {
			text[cellId] = writePastedValue(block[0][0], text[cellId]);
		}
		return { object: { ...table, text } };
	}

	const activeRange = pick.ranges[pick.ranges.length - 1];
	const rect = readTableCellRect(
		collectTableCellRange(table, activeRange.anchorId, activeRange.focusId),
	);
	if (rect === null) {
		return null;
	}
	const neededRowCount = rect.top + blockRowCount;
	const neededColumnCount = rect.left + blockColumnCount;
	const addedRowCount = neededRowCount - table.rows.length;
	const addedColumnCount = neededColumnCount - table.columns.length;
	if (
		(addedRowCount > 0 || addedColumnCount > 0) &&
		!isWithinPasteLimits(
			Math.max(neededRowCount, table.rows.length),
			Math.max(neededColumnCount, table.columns.length),
		)
	) {
		return null;
	}

	const grown = appendTableGridTracks(table, addedRowCount, addedColumnCount);
	const text = { ...grown.text };
	block.forEach((blockRow, rowOffset) => {
		blockRow.forEach((value, columnOffset) => {
			const row = rect.top + rowOffset;
			const column = rect.left + columnOffset;
			text[tableCellTextSlotId(row, column)] = writePastedValue(
				value,
				resolveTableCell(grown, row, column),
			);
		});
	});
	return {
		object: { ...grown, text },
		pickedRanges: [
			{
				anchorId: tableCellTextSlotId(rect.top, rect.left),
				focusId: tableCellTextSlotId(neededRowCount - 1, neededColumnCount - 1),
			},
		],
	};
};

/**
 * Paste over a cell pick. The cells a table's copy carried in `data` are pasted
 * whole — text runs, typography and fill; text from elsewhere is read as
 * tab-separated values (parseTableTsv) and replaces the text, each cell
 * keeping its fill and typography as table_fill_cells does. `data` that is no
 * rectangle of cells, or that would leave the table failing its own state check
 * (isValidTableState), is ignored for the text beside it.
 *
 * With no `data`, the formatting of the `html` beside the text — a
 * spreadsheet's, say — is laid over each cell's own: fill, weight, style,
 * decoration, text color and alignment, read per cell (readTableHtmlGrid,
 * matchTableHtmlStyles). HTML that does not describe the same block as the
 * text, cannot be parsed, or would leave the table failing isValidTableState
 * is ignored, the text pasted alone.
 *
 * One value pasted over several picked cells goes into every one of them, the
 * pick staying as it was. Otherwise the block is written from the upper-left
 * cell of the active range (the last), the pick moving to the cells written, and
 * the rows and columns it runs past the table are appended, styled as the last
 * row and column (appendTableGridTracks). Registered as the `paste` of the
 * table's `"textSlot"` part.
 *
 * @param table - The table to paste into; left untouched
 * @param pick - The cell pick the paste lands on
 * @param content - The clipboard; `data` is read only when it came from the `"textSlot"` kind, and `html` only for formatting
 * @returns The written table and the cells to pick; null when the table would grow past TABLE_PASTE_LIMITS, or the text reads past them
 */
export const pasteTableCells = (
	table: TableState,
	pick: ObjectPartPick,
	content: ObjectPartPasteContent,
): PasteResult | null => {
	const copiedCells =
		content.sourcePartKind === TEXT_SLOT_PART_KIND
			? readCopiedCells(content.data)
			: null;
	if (copiedCells !== null) {
		const written = writePastedBlock(
			table,
			pick,
			copiedCells.map((row) => row.map((cell) => ({ cell }))),
		);
		if (written === null || isValidTableState(written.object)) {
			return written;
		}
	}
	const pastedTexts = parseTableTsv(content.text);
	if (pastedTexts === null) {
		return null;
	}
	const styledTexts =
		content.html === undefined
			? null
			: readStyledTexts(content.html, pastedTexts);
	if (styledTexts !== null) {
		const written = writePastedBlock(table, pick, styledTexts);
		if (written === null || isValidTableState(written.object)) {
			return written;
		}
	}
	return writePastedBlock(table, pick, toTextValues(pastedTexts));
};
