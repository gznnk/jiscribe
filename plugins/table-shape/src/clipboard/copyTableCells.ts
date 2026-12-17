import type {
	ObjectPartClipboardContent,
	ObjectPartPick,
} from "@jiscribe/canvas-sdk";
import { richTextToPlain } from "@jiscribe/canvas-sdk/doc";

import { formatTableHtml } from "./formatTableHtml";
import { formatTableTsv } from "./formatTableTsv";
import { readTableCellRect } from "../grid/readTableCellRect";
import { resolveTableCell } from "../grid/resolveTableCell";
import type { TableCell } from "../schema/TableDoc";
import type { TableState } from "../state/TableState";

/**
 * Copy over a cell pick: the rectangle it covers, as tab-separated text for
 * other applications (formatTableTsv), as an HTML table for those that read
 * styles — spreadsheets — (formatTableHtml), and as the cells themselves —
 * text runs, typography and fill — for a paste back into a table
 * (pasteTableCells).
 * Registered as the `copy` of the table's `"textSlot"` part.
 *
 * @param table - The table the cells are read from; left untouched
 * @param pick - The cell pick; its one range is copied
 * @returns The content, `data` being the cells row by row and `html` the table; null for a pick of several ranges, which a spreadsheet refuses to copy too
 */
export const copyTableCells = (
	table: TableState,
	pick: ObjectPartPick,
): ObjectPartClipboardContent | null => {
	if (pick.ranges.length !== 1) {
		return null;
	}
	const rect = readTableCellRect(pick.partIds);
	if (rect === null) {
		return null;
	}
	const cells: TableCell[][] = [];
	for (let row = rect.top; row <= rect.bottom; row++) {
		const rowCells: TableCell[] = [];
		for (let column = rect.left; column <= rect.right; column++) {
			rowCells.push(resolveTableCell(table, row, column));
		}
		cells.push(rowCells);
	}
	return {
		text: formatTableTsv(
			cells.map((rowCells) =>
				rowCells.map((cell) => richTextToPlain(cell.text)),
			),
		),
		data: cells,
		html: formatTableHtml(cells, table.fill),
	};
};
