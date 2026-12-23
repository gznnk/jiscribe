import { TEXT_SLOT_STYLE_KEYS } from "@jiscribe/canvas-sdk/doc";

import type { TableCell } from "../schema/TableDoc";

/**
 * An empty cell styled as `sourceCell` is: its `fill` and every typography field
 * it sets, never its text. Only the fields actually set are copied, so the new
 * cell gains no `undefined`-valued keys and still folds to bare text on save when
 * the source carried nothing but text (mapTableGridToCells).
 *
 * @param sourceCell - The cell to take the styling of; left untouched
 * @returns A fresh cell whose text is `""`
 */
export const createEmptyCellStyledAs = (sourceCell: TableCell): TableCell => {
	const emptyCell: TableCell = { text: "" };
	for (const key of TEXT_SLOT_STYLE_KEYS) {
		if (sourceCell[key] !== undefined) {
			Object.assign(emptyCell, { [key]: sourceCell[key] });
		}
	}
	if (sourceCell.fill !== undefined) {
		emptyCell.fill = sourceCell.fill;
	}
	return emptyCell;
};
