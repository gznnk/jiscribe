import type { Node } from "prosemirror-model";
import type { EditorState } from "prosemirror-state";

import { followSelection, readBlockId } from "./followSelection";
import { applyPageTransaction, markIncoming } from "./pageTransactions";

const sumNodeSizes = (nodes: readonly Node[]): number =>
	nodes.reduce((sum, { nodeSize }) => sum + nodeSize, 0);

/**
 * Takes in another version of the page on screen, as one undo step. The run of blocks the
 * two differ in is replaced in one change and nothing around it, so the elements there
 * stay where they are; what is selected stays on the same letters (followSelection). Only
 * a change of an attribute of the page itself, as `headingNumbers`, has ProseMirror make
 * every element anew.
 *
 * @param state - The state holding the page on screen
 * @param nextPageNode - The version to take in (createPageNode)
 * @returns The state holding that version; `state` itself when the two say the same,
 *   as when only one of the files spells a default out
 */
export const applyPageDoc = (
	state: EditorState,
	nextPageNode: Node,
): EditorState => {
	const { doc, tr: transaction } = state;
	if (doc.eq(nextPageNode)) {
		return state;
	}
	if (!doc.sameMarkup(nextPageNode)) {
		for (const [name, value] of Object.entries(nextPageNode.attrs)) {
			if (doc.attrs[name] !== value) {
				transaction.setDocAttribute(name, value);
			}
		}
	}

	const blocks = doc.children;
	const nextBlocks = nextPageNode.children;
	const sharedLimit = Math.min(blocks.length, nextBlocks.length);
	let sharedAtStart = 0;
	while (
		sharedAtStart < sharedLimit &&
		blocks[sharedAtStart].eq(nextBlocks[sharedAtStart])
	) {
		sharedAtStart++;
	}
	let sharedAtEnd = 0;
	while (
		sharedAtEnd < sharedLimit - sharedAtStart &&
		blocks[blocks.length - 1 - sharedAtEnd].eq(
			nextBlocks[nextBlocks.length - 1 - sharedAtEnd],
		)
	) {
		sharedAtEnd++;
	}
	const changedStart = sumNodeSizes(blocks.slice(0, sharedAtStart));
	const shownBlocksById = new Map(
		blocks
			.slice(sharedAtStart, blocks.length - sharedAtEnd)
			.map((block) => [readBlockId(block), block]),
	);
	// The run between two changes far apart is most of the page: the history would hold a
	// copy of it for each version taken in.
	const changedBlocks = nextBlocks
		.slice(sharedAtStart, nextBlocks.length - sharedAtEnd)
		.map((nextBlock) => {
			const shownBlock = shownBlocksById.get(readBlockId(nextBlock));
			return shownBlock?.eq(nextBlock) ? shownBlock : nextBlock;
		});
	if (sharedAtStart < Math.max(blocks.length, nextBlocks.length)) {
		transaction.replaceWith(
			changedStart,
			sumNodeSizes(blocks.slice(0, blocks.length - sharedAtEnd)),
			changedBlocks,
		);
	}
	transaction.setSelection(
		followSelection({
			state,
			nextPageNode: transaction.doc,
			changedRun: {
				start: changedStart,
				end: changedStart + sumNodeSizes(changedBlocks),
			},
		}),
	);
	return applyPageTransaction(state, markIncoming(transaction));
};
