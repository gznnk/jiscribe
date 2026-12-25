import { Fragment, Slice } from "prosemirror-model";
import type { Transaction } from "prosemirror-state";
import { TextSelection } from "prosemirror-state";
import { ReplaceStep } from "prosemirror-transform";

import { convertBlockContent } from "../convertBlockContent";

/**
 * Puts the text of a block behind that of the one before, whose kind, id and `meta` stay,
 * and the caret where they meet. Text joined onto code is characters alone there.
 *
 * @param position - The place between the two, both of them with text
 */
export const joinBlocks = (
	transaction: Transaction,
	position: number,
): Transaction => {
	const { nodeBefore, nodeAfter } = transaction.doc.resolve(position);
	const { type, attrs } = nodeBefore!;
	if (type === nodeAfter!.type) {
		transaction.join(position);
	} else {
		const joinedEnd = type.create(attrs, convertBlockContent(nodeAfter!, type));
		transaction.step(
			new ReplaceStep(
				position - 1,
				position + nodeAfter!.nodeSize,
				new Slice(Fragment.from(joinedEnd), 1, 0),
			),
		);
	}
	return transaction.setSelection(
		TextSelection.create(transaction.doc, position - 1),
	);
};
