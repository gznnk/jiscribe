import type { Node } from "prosemirror-model";
import type { EditorState, Transaction } from "prosemirror-state";

import { keepSelectionInPlace } from "../keepSelectionInPlace";
import { markOwnStep } from "../pageTransactions";

/** A block the selection touches, or the caret is in. */
export type SelectedBlock = {
	block: Node;
	/** Where in its content the selection starts and ends. */
	from: number;
	to: number;
	/** The block above it, changed already where it is selected too; null at the top. */
	blockAbove: Node | null;
};

/**
 * Changes the blocks the selection touches, from the top, and leaves it on the same
 * letters. By one step, however many they are: one a block takes quadratic time together.
 *
 * @param changeBlock - Gives what takes the block's place, of the same length; the block
 *   itself to leave it alone
 * @returns The change, a step of its own; null when no block is another than before
 */
export const createBlocksTransaction = (
	{ doc, selection, tr: transaction }: EditorState,
	changeBlock: (selectedBlock: SelectedBlock) => Node,
): Transaction | null => {
	const { from, to } = selection;
	let position = 0;
	let blockAbove: Node | null = null;
	let changedStart: number | null = null;
	let changedEnd = 0;
	const nextBlocks: Node[] = [];
	let changedCount = 0;
	for (const block of doc.children) {
		const contentStart = position + 1;
		const end = position + block.nodeSize;
		const nextBlock: Node =
			position < to && end > from
				? changeBlock({
						block,
						from: Math.max(from - contentStart, 0),
						to: Math.min(to - contentStart, block.content.size),
						blockAbove,
					})
				: block;
		if (nextBlock !== block) {
			changedStart ??= position;
			changedEnd = end;
			changedCount = nextBlocks.length + 1;
		}
		if (changedStart !== null) {
			nextBlocks.push(nextBlock);
		}
		blockAbove = nextBlock;
		position = end;
	}
	return changedStart === null
		? null
		: keepSelectionInPlace(
				markOwnStep(
					transaction.replaceWith(
						changedStart,
						changedEnd,
						nextBlocks.slice(0, changedCount),
					),
				),
				selection,
			);
};
