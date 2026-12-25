import type { Transaction } from "prosemirror-state";
import { Selection } from "prosemirror-state";

/**
 * Selects what was selected before steps that left every block as long as it was. Mapped
 * through them, a place in a block they put in anew would go to its end.
 *
 * @param selection - The selection from before the steps
 */
export const keepSelectionInPlace = (
	transaction: Transaction,
	selection: Selection,
): Transaction =>
	transaction.setSelection(
		Selection.fromJSON(transaction.doc, selection.toJSON()),
	);
