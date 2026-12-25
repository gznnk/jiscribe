import type { EditorState, Transaction } from "prosemirror-state";
import { NodeSelection } from "prosemirror-state";

import { deleteSelectedText } from "./deleteSelectedText";
import { isWithinParagraph } from "./isWithinParagraph";
import { joinBlocks } from "./joinBlocks";
import { createPlainerKindTransaction } from "./splitParagraph";
import { pageSchema } from "../pageSchema";

/** Selects a block the page does not know, which a second press deletes. */
const selectUnknownBlock = (
	state: EditorState,
	position: number,
): Transaction =>
	state.tr
		.setSelection(NodeSelection.create(state.doc, position))
		.scrollIntoView();

/**
 * What Backspace does beyond taking out characters of a paragraph: over paragraphs or a
 * block that are selected, and at the start of a paragraph, which it makes a step plainer
 * (createPlainerKindTransaction) and then joins onto the one before.
 *
 * @returns Null where the browser has a character or a stretch of one paragraph to take
 *   out, and at the start of the page, where there is nothing to do
 */
export const createBackspaceTransaction = (
	state: EditorState,
): Transaction | null => {
	const { selection, doc } = state;
	if (!isWithinParagraph(selection)) {
		return deleteSelectedText(state.tr).scrollIntoView();
	}
	const { $from, empty } = selection;
	if (!empty || $from.parentOffset > 0) {
		return null;
	}
	const plainerTransaction = createPlainerKindTransaction(state);
	if (plainerTransaction !== null) {
		return plainerTransaction.scrollIntoView();
	}
	const start = $from.before();
	const previousBlock = doc.resolve(start).nodeBefore;
	if (previousBlock === null) {
		return null;
	}
	const previousStart = start - previousBlock.nodeSize;
	if (previousBlock.type === pageSchema.nodes.unknownBlock) {
		return selectUnknownBlock(state, previousStart);
	}
	return previousBlock.content.size === 0
		? state.tr.delete(previousStart, start).scrollIntoView()
		: joinBlocks(state.tr, start).scrollIntoView();
};

/**
 * What Delete does beyond taking out characters of a paragraph: over paragraphs or a
 * block that are selected, and at the end of a paragraph, which the next is joined onto.
 *
 * @returns Null where the browser has a character or a stretch of one paragraph to take
 *   out, and at the end of the page
 */
export const createDeleteTransaction = (
	state: EditorState,
): Transaction | null => {
	const { selection, doc } = state;
	if (!isWithinParagraph(selection)) {
		return deleteSelectedText(state.tr).scrollIntoView();
	}
	const { $from, empty } = selection;
	if (!empty || $from.parentOffset < $from.parent.content.size) {
		return null;
	}
	const end = $from.after();
	const nextBlock = doc.resolve(end).nodeAfter;
	if (nextBlock === null) {
		return null;
	}
	return nextBlock.type === pageSchema.nodes.unknownBlock
		? selectUnknownBlock(state, end)
		: joinBlocks(state.tr, end).scrollIntoView();
};
