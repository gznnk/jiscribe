import { Fragment, Slice } from "prosemirror-model";
import type { EditorState, Transaction } from "prosemirror-state";
import { NodeSelection, TextSelection } from "prosemirror-state";
import { dropPoint, ReplaceStep } from "prosemirror-transform";

import { deleteSelectedText } from "./deleteSelectedText";
import { pageSchema } from "../pageSchema";
import { markOwnStep } from "../pageTransactions";

const { codeBlock, paragraph, unknownBlock } = pageSchema.nodes;

/**
 * Moves what is selected to another place, with everything about it: blocks the page does
 * not know, ids and `meta`. It ends up selected. Dropped into code it is one run of text.
 *
 * @param position - Where it is dropped, a position of the page as it is
 * @returns The change, a step of its own; null where nothing is to happen: nothing is
 *   selected, it is dropped on itself, or into code with a block the page does not know in it
 */
export const createMoveTransaction = (
	state: EditorState,
	position: number,
): Transaction | null => {
	const { doc, selection } = state;
	const { from, to } = selection;
	if (selection.empty || (position >= from && position <= to)) {
		return null;
	}
	const movedText = doc.textBetween(from, to, "\n");
	const isBlock = selection instanceof NodeSelection;
	const slice = selection.content();
	const transaction = deleteSelectedText(markOwnStep(state.tr));
	const dropped = transaction.mapping.map(position);
	const isInCode = transaction.doc.resolve(dropped).parent.type === codeBlock;
	// A block goes beside the paragraph it is dropped on.
	const target =
		isBlock && !isInCode
			? (dropPoint(transaction.doc, dropped, slice) ?? dropped)
			: dropped;

	const selectMoved = (start: number, end: number): Transaction =>
		transaction.setSelection(
			TextSelection.between(
				transaction.doc.resolve(start),
				transaction.doc.resolve(end),
			),
		);

	if (isInCode) {
		const hasUnknownBlock = slice.content.content.some(
			({ type }) => type === unknownBlock,
		);
		if (hasUnknownBlock || movedText === "") {
			return null;
		}
		transaction.insertText(movedText, target);
		return selectMoved(target, target + movedText.length);
	}
	const $target = transaction.doc.resolve(target);
	if ($target.depth > 0) {
		if (
			slice.content.childCount > 1 &&
			slice.content.lastChild!.type === codeBlock &&
			target < $target.end()
		) {
			// What stands behind the place cannot go on in the code: it stays a paragraph of
			// the kind it is, in the format it has.
			const { kind, listLevel } = $target.parent.attrs;
			transaction
				.split(target, 1, [{ type: paragraph, attrs: { kind, listLevel } }])
				.step(
					new ReplaceStep(target, target + 1, new Slice(slice.content, 1, 0)),
				);
			return selectMoved(target, target + slice.size);
		}
		// A stretch of text, both of whose ends go on in the paragraph it is dropped in.
		transaction.step(new ReplaceStep(target, target, slice));
		return selectMoved(target, target + slice.size);
	}
	// Between two blocks. The paragraph the stretch began in stays where it was, with
	// its id and its `meta`.
	const [firstBlock, ...otherBlocks] = slice.content.content;
	const blocks = isBlock
		? slice.content
		: Fragment.from([
				firstBlock.type.create(
					{ ...firstBlock.attrs, id: null, meta: null },
					firstBlock.content,
				),
				...otherBlocks,
			]);
	transaction.replace(target, target, new Slice(blocks, 0, 0));
	return isBlock
		? transaction.setSelection(NodeSelection.create(transaction.doc, target))
		: selectMoved(target + 1, target + blocks.size - 1);
};
