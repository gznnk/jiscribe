import { isHistoryTransaction } from "prosemirror-history";
import type { Node } from "prosemirror-model";
import type { Transaction } from "prosemirror-state";
import { Plugin } from "prosemirror-state";

import { isEmptyPageNode } from "../createPageNode";
import { readBlockId } from "../followSelection";
import { pageSchema } from "../pageSchema";
import { isIncoming } from "../pageTransactions";

const { unknownBlock, paragraph, hardBreak } = pageSchema.nodes;

/** Gives every paragraph without an id one, and one whose id a block before it has. */
const repairIds = (transaction: Transaction, pageNode: Node): void => {
	const seenIds = new Set<string>();
	pageNode.forEach((block, position) => {
		const id = readBlockId(block);
		if (id !== null && !seenIds.has(id)) {
			seenIds.add(id);
			return;
		}
		if (block.type !== unknownBlock) {
			transaction.setNodeAttribute(position, "id", crypto.randomUUID());
		}
	});
};

/** Makes each "\n" among the characters of a paragraph the line break it is read back as. */
const repairLineBreaks = (transaction: Transaction, pageNode: Node): void => {
	pageNode.forEach((block, blockPosition) => {
		if (block.type !== paragraph) {
			return;
		}
		block.forEach((inline, offset) => {
			// The same length, so that no position moves.
			for (const { index } of (inline.text ?? "").matchAll(/\n/g)) {
				const position = blockPosition + 1 + offset + index;
				transaction.replaceWith(
					position,
					position + 1,
					hardBreak.create(null, null, inline.marks),
				);
			}
		});
	});
};

/**
 * Makes the plugin that keeps the page one that can be written to a file and read back as
 * the same: every paragraph has an id of its own, the earlier one keeping it, and a line
 * break is a node. Versions that came from outside and those the history goes back to are
 * so already.
 */
export const createParagraphRepairPlugin = (): Plugin =>
	new Plugin({
		appendTransaction: (transactions, previousState, state) => {
			if (
				!transactions.some(({ docChanged }) => docChanged) ||
				transactions.some(
					(transaction) =>
						isHistoryTransaction(transaction) || isIncoming(transaction),
				) ||
				// Not written in yet.
				(isEmptyPageNode(previousState.doc) && isEmptyPageNode(state.doc))
			) {
				return null;
			}
			const { tr: transaction } = state;
			repairLineBreaks(transaction, state.doc);
			repairIds(transaction, state.doc);
			return transaction.docChanged ? transaction : null;
		},
	});
