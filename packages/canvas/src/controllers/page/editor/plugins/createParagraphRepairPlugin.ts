import { isHistoryTransaction } from "prosemirror-history";
import type { Node } from "prosemirror-model";
import type { Transaction } from "prosemirror-state";
import { Plugin, Selection } from "prosemirror-state";

import { convertBlockContent } from "../convertBlockContent";
import { isEmptyPageNode } from "../createPageNode";
import type { ChangedRun } from "../findChangedRun";
import { findChangedRun } from "../findChangedRun";
import { readBlockId } from "../followSelection";
import { pageSchema } from "../pageSchema";
import { isIncoming } from "../pageTransactions";

const { unknownBlock, paragraph } = pageSchema.nodes;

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

/**
 * Makes each "\n" among the characters of a paragraph the line break it is read back as.
 * One step a paragraph, for the reason convertBlockContent has.
 *
 * @param run - The blocks to look at (findChangedRun)
 */
const repairLineBreaks = (
	transaction: Transaction,
	{ start, nextEnd }: ChangedRun,
): void => {
	const { doc: pageNode, selection } = transaction;
	let blockPosition = 0;
	pageNode.children.slice(0, nextEnd).forEach((block, index) => {
		const contentStart = blockPosition + 1;
		blockPosition += block.nodeSize;
		if (
			index >= start &&
			block.type === paragraph &&
			block.children.some(({ text }) => text?.includes("\n"))
		) {
			transaction.replaceWith(
				contentStart,
				contentStart + block.content.size,
				convertBlockContent(block, paragraph),
			);
		}
	});
	if (transaction.docChanged) {
		// The same length, so that no position moves; mapped through the step, one in there
		// would go to its end.
		transaction.setSelection(
			Selection.fromJSON(transaction.doc, selection.toJSON()),
		);
	}
};

/** Whether the blocks of a run are, id by id, those there were before: none new, none twice. */
const areIdsKept = (
	previousPageNode: Node,
	pageNode: Node,
	{ start, previousEnd, nextEnd }: ChangedRun,
): boolean =>
	previousEnd === nextEnd &&
	pageNode.children.slice(start, nextEnd).every((block, i) => {
		const id = readBlockId(block);
		return id !== null && id === readBlockId(previousPageNode.child(start + i));
	});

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
			// The page before was so already, and so is every block it is shared by.
			const changedRun = findChangedRun(previousState.doc, state.doc);
			repairLineBreaks(transaction, changedRun);
			if (!areIdsKept(previousState.doc, state.doc, changedRun)) {
				repairIds(transaction, state.doc);
			}
			return transaction.docChanged ? transaction : null;
		},
	});
