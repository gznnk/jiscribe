import { isCssSafeValue, isObject } from "@jiscribe/basic-validators";
import { isRichText, isTextRows, isTextSlot } from "@jiscribe/canvas-sdk/doc";

import type { TableCell } from "../schema/TableDoc";

/**
 * One cell holds one body of text: the plain string it is, or the runs parts of it
 * are styled in. The row-partitioned form a compartment takes is refused although
 * the shared slot guard admits it — `TableCellDoc` has no way to write rows, so a
 * cell holding them would be drawn and edited yet save a document the doc
 * validator refuses on the next open.
 */
const isCellText = (value: unknown): boolean =>
	isRichText(value) && !isTextRows(value);

/**
 * One cell: a text slot holding one body, plus the background a table adds to one.
 * The background is held to the same check the doc side gives it: it is inlined
 * into a CSS declaration, and state arriving from a paste has not been through the
 * parser. The typography is checked for its declared types only; whether it is
 * safe to inline is the whole state's check (isValidTableState).
 *
 * @param value - Value to check; the doc's short form (bare text) is rejected
 * @returns True for a value shaped as a cell a TableState holds, typography safety aside
 */
export const isTableCell = (value: unknown): value is TableCell => {
	if (!isObject(value)) {
		return false;
	}
	// Read before the slot guard narrows the value: `fill` is the table's own field,
	// which `TextSlot` does not declare.
	if (value.fill !== undefined && !isCssSafeValue(value.fill)) {
		return false;
	}
	return isTextSlot(value) && isCellText(value.text);
};
