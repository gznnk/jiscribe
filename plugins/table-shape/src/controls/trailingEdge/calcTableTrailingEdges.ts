import type { Point } from "@jiscribe/geometry";

import type { TableAxis } from "../../grid/tableTrack";
import { readCachedTableLayout } from "../../layout/readCachedTableLayout";
import type { TableState } from "../../state/TableState";

/** One edge of the table as a segment in world coordinates. */
export type TableEdgeSegment = {
	/** The edge's end nearer the corner the table is drawn from. */
	from: Point;
	/** The edge's other end, the corner diagonal to the drawn one. */
	to: Point;
};

/**
 * Where the table's two trailing edges lie in world coordinates, keyed by the axis
 * whose last track each one closes: `column` the right edge, after the last
 * column, and `row` the bottom edge, after the last row. Trailing means away from
 * the corner the table is drawn from, its top-left (resizeTableHoldingEdges).
 *
 * Read from the layout rather than from the state's box, so the edges sit on the
 * outline even on the render before the content resizer has written the derived
 * size back — the same reason the drawing reads it (Table).
 *
 * @param table - The table to place; the layout's edges are offset by its center
 * @returns Both edges, each running its full length and ending at the bottom-right corner
 */
export const calcTableTrailingEdges = (
	table: TableState,
): Record<TableAxis, TableEdgeSegment> => {
	const { cx, cy } = table;
	const { columnEdgeXs, rowEdgeYs } = readCachedTableLayout(table);
	const left = cx + columnEdgeXs[0];
	const top = cy + rowEdgeYs[0];
	const right = cx + columnEdgeXs[columnEdgeXs.length - 1];
	const bottom = cy + rowEdgeYs[rowEdgeYs.length - 1];
	const farCorner = { x: right, y: bottom };
	return {
		column: { from: { x: right, y: top }, to: farCorner },
		row: { from: { x: left, y: bottom }, to: farCorner },
	};
};
