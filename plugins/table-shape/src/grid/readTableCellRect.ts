import { parseTableCellTextSlotId } from "../schema/TableDoc";

/** A rectangle of cells, every bound 0-based and inclusive. */
export type TableCellRect = {
	/** The upper row. */
	top: number;
	/** The left column. */
	left: number;
	/** The lower row, `top` or below it. */
	bottom: number;
	/** The right column, `left` or right of it. */
	right: number;
};

/**
 * The smallest rectangle holding every named cell — the rectangle itself for
 * the cells collectTableCellRange gives back.
 *
 * @param cellIds - Cell ids as `state.text` keys them; whether the grid holds them is not asked
 * @returns The rectangle, or null for an empty list or one holding an id that is no cell id
 */
export const readTableCellRect = (
	cellIds: readonly string[],
): TableCellRect | null => {
	let rect: TableCellRect | null = null;
	for (const cellId of cellIds) {
		const cell = parseTableCellTextSlotId(cellId);
		if (cell === null) {
			return null;
		}
		rect =
			rect === null
				? {
						top: cell.row,
						left: cell.column,
						bottom: cell.row,
						right: cell.column,
					}
				: {
						top: Math.min(rect.top, cell.row),
						left: Math.min(rect.left, cell.column),
						bottom: Math.max(rect.bottom, cell.row),
						right: Math.max(rect.right, cell.column),
					};
	}
	return rect;
};
