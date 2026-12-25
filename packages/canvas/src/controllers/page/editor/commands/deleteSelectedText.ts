import type { ResolvedPos } from "prosemirror-model";
import type { Transaction } from "prosemirror-state";
import {
	AllSelection,
	NodeSelection,
	Selection,
	TextSelection,
} from "prosemirror-state";

import { pageSchema } from "../pageSchema";

/** Puts the caret in the text nearest to a place, that before it first; on a block where the page has none. */
const setCaretNear = (
	transaction: Transaction,
	$position: ResolvedPos,
): void => {
	transaction.setSelection(
		Selection.findFrom($position, -1, true) ??
			Selection.findFrom($position, 1, true) ??
			Selection.near($position),
	);
};

/** Whether everything the page says is selected, in more than the one paragraph it is. */
const isWholePageSelected = ({ doc, selection }: Transaction): boolean =>
	selection instanceof AllSelection ||
	(doc.childCount > 1 &&
		selection.from <= 1 &&
		selection.to >= doc.content.size - 1);

/**
 * Deletes what is selected and leaves the caret there. Paragraphs selected across become
 * the first of them, with its kind and its id; of a whole page one empty paragraph is
 * left. A block selected by itself goes whole.
 *
 * ProseMirror's own way leaves two paragraphs where the one text cannot stand in the
 * other's block as it is, as text with marks in code.
 *
 * @param transaction - The change to add it to; a caret alone deletes nothing
 */
export const deleteSelectedText = (transaction: Transaction): Transaction => {
	const { selection } = transaction;
	if (selection.empty) {
		return transaction;
	}
	if (isWholePageSelected(transaction) || transaction.doc.childCount === 0) {
		transaction.replaceWith(
			0,
			transaction.doc.content.size,
			pageSchema.nodes.paragraph.create(),
		);
		return transaction.setSelection(TextSelection.create(transaction.doc, 1));
	}
	const { from, to, $from, $to } = selection;
	if (selection instanceof NodeSelection) {
		if (transaction.doc.childCount === 1) {
			transaction.replaceWith(from, to, pageSchema.nodes.paragraph.create());
		} else {
			transaction.delete(from, to);
		}
		setCaretNear(transaction, transaction.doc.resolve(from));
		return transaction;
	}
	if ($from.sameParent($to)) {
		return transaction.delete(from, to);
	}
	transaction
		.delete($to.start(), to)
		.delete($from.after(), $to.before())
		.delete(from, $from.end())
		.join(from + 1);
	return transaction.setSelection(TextSelection.create(transaction.doc, from));
};
