import type { Slice } from "prosemirror-model";
import type { EditorState, Transaction } from "prosemirror-state";

import { createInsertedBlocksTransaction } from "./insertBlocks";
import { createInsertedTextTransaction } from "./insertText";

/**
 * Puts what a clipboard or a drop holds in place of the selection: its HTML where
 * anything is left of that, else its plain text, which code takes in either case.
 *
 * @param slice - What the HTML was read as (cleanPastedSlice)
 * @param text - The plain text beside it; "" for none
 * @returns As createInsertedBlocksTransaction
 */
export const createHtmlOrTextTransaction = (
	state: EditorState,
	{ content }: Slice,
	text: string,
): Transaction | null =>
	createInsertedBlocksTransaction(
		state,
		content.content,
		text === "" ? undefined : text.replace(/\r\n?/g, "\n"),
	) ?? createInsertedTextTransaction(state, text);
