import type { ParagraphKind } from "@jiscribe/doc";
import type { EditorState, Transaction } from "prosemirror-state";

import { createBlocksTransaction } from "./createBlocksTransaction";
import { changeBlockKind } from "../changeBlockKind";

/**
 * Makes every paragraph the selection touches one of a kind (changeBlockKind).
 *
 * @returns The change, a step of its own; null when all of them are of it already
 */
export const createParagraphKindTransaction = (
	state: EditorState,
	kind: ParagraphKind,
): Transaction | null =>
	createBlocksTransaction(state, ({ block }) => changeBlockKind(block, kind));
