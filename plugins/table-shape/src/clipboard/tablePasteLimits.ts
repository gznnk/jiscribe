/**
 * How large a paste may leave a table, and how much of a clipboard is read:
 * past any of them the paste is refused (pasteTableCells). Checked only where a
 * paste would add rows or columns, so a table already past them still takes a
 * paste that fits inside it.
 */
export const TABLE_PASTE_LIMITS = {
	/** Most rows. */
	rowCount: 1000,
	/** Most columns. */
	columnCount: 100,
	/** Most cells, rows times columns. */
	cellCount: 20000,
} as const;
