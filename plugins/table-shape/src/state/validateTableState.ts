import { isArray, isNumber, isObject } from "@jiscribe/basic-validators";
import type { ObjectStateValidator } from "@jiscribe/canvas";
import { createFrameStateValidator } from "@jiscribe/canvas-sdk";
import type { StateRecord } from "@jiscribe/canvas-sdk";

import { isTableCell } from "./isTableCell";
import {
	tableCellTextSlotIds,
	TABLE_MIN_COLUMN_WIDTH,
	TABLE_MIN_ROW_HEIGHT,
	TableFeatures,
} from "../schema/TableDoc";

/** One column: the stored width, within the bound the doc side holds it to. */
const isTableColumn = (value: unknown): boolean =>
	isObject(value) &&
	isNumber(value.width) &&
	value.width >= TABLE_MIN_COLUMN_WIDTH;

/** One row: the optional lower bound on how tall it is drawn. */
const isTableRow = (value: unknown): boolean =>
	isObject(value) &&
	(value.height === undefined ||
		(isNumber(value.height) && value.height >= TABLE_MIN_ROW_HEIGHT));

/** A non-empty track list (columns or rows) whose every entry passes `isEntry`. */
const isTrackList = (
	value: unknown,
	isEntry: (entry: unknown) => boolean,
): value is unknown[] =>
	isArray(value) && value.length > 0 && value.every(isEntry);

/**
 * Validates the grid on untrusted state (clipboard, external sync): the columns
 * and rows are well-formed track lists, and the cells are exactly the grid's,
 * keyed row by row. The shared text check only
 * knows the general keyed form (any key, any count), so without this a pasted
 * table could arrive with a cell the grid has no place to draw, or be missing one
 * the grid draws — which reads as an empty cell yet is written back by the mapper
 * as `""`, quietly changing the document.
 *
 * The key *order* is checked, not just the key set: it is what makes the first key
 * the top-left cell and what Tab walks (TextSlots), so a reordered map would draw
 * correctly and step through the table wrongly.
 */
const isValidTableGrid = (o: StateRecord): boolean => {
	if (
		!isTrackList(o.columns, isTableColumn) ||
		!isTrackList(o.rows, isTableRow)
	) {
		return false;
	}
	const text = o.text;
	if (!isObject(text)) {
		return false;
	}
	const cellIds = tableCellTextSlotIds(o.rows.length, o.columns.length);
	const keys = Object.keys(text);
	if (keys.length !== cellIds.length) {
		return false;
	}
	if (keys.some((key, index) => key !== cellIds[index])) {
		return false;
	}
	return Object.values(text).every(isTableCell);
};

/** Validates TableState (Frame-family common logic + the grid and its cells). */
export const isValidTableState: ObjectStateValidator =
	createFrameStateValidator(TableFeatures, isValidTableGrid);
