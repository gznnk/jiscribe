import { createEmptyCellStyledAs } from "./createEmptyCellStyledAs";
import { rebuildTableGrid } from "./rebuildTableGrid";
import { resolveTableCell } from "./resolveTableCell";
import type { TableGrid } from "./TableGrid";

/**
 * Appends empty rows below the last and empty columns right of the last in one
 * rebuild, each styled as the last track of its axis — what
 * insertTableGridTrack does for one track at the end, repeated. A new cell
 * takes the `fill` and typography of the last row's cell in its column, or of
 * the last column's cell in its row, and a cell both new in row and column
 * those of the last cell. No cell id is renumbered, appending past every one.
 *
 * @param grid - The table to grow; left untouched
 * @param addedRowCount - Rows to append, copying the last row's stored height; 0 or less appends none
 * @param addedColumnCount - Columns to append, copying the last column's width; 0 or less appends none
 * @returns A new grid of the same kind, or `grid` itself when nothing is appended
 */
export const appendTableGridTracks = <Grid extends TableGrid>(
	grid: Grid,
	addedRowCount: number,
	addedColumnCount: number,
): Grid => {
	if (addedRowCount <= 0 && addedColumnCount <= 0) {
		return grid;
	}
	const lastRow = grid.rows.length - 1;
	const lastColumn = grid.columns.length - 1;
	const rows = [
		...grid.rows,
		...Array.from(
			{ length: Math.max(addedRowCount, 0) },
			() => grid.rows[lastRow],
		),
	].map((row) => ({ ...row }));
	const columns = [
		...grid.columns,
		...Array.from(
			{ length: Math.max(addedColumnCount, 0) },
			() => grid.columns[lastColumn],
		),
	].map((column) => ({ ...column }));
	return rebuildTableGrid(grid, rows, columns, (row, column) =>
		row <= lastRow && column <= lastColumn
			? resolveTableCell(grid, row, column)
			: createEmptyCellStyledAs(
					resolveTableCell(
						grid,
						Math.min(row, lastRow),
						Math.min(column, lastColumn),
					),
				),
	);
};
