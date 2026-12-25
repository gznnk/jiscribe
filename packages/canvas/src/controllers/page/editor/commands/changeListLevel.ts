import { isListParagraphKind, MAX_LIST_LEVEL } from "@jiscribe/doc";
import type { Node } from "prosemirror-model";
import type { EditorState, Transaction } from "prosemirror-state";

import { createBlocksTransaction } from "./createBlocksTransaction";
import { readBlockKind } from "../readBlockKind";

/** The level of a list item; null for any other block. */
const readListLevel = (block: Node): number | null => {
	const kind = readBlockKind(block);
	return kind !== null && isListParagraphKind(kind)
		? block.attrs.listLevel
		: null;
};

/**
 * Moves the list items the selection touches one level in or out: in, no further than one
 * level below the item right above, and never the first of a list. An item a file has
 * deeper than that stays where it is.
 *
 * @returns The change, a step of its own; null when no item can be moved
 */
export const createListLevelTransaction = (
	state: EditorState,
	direction: "in" | "out",
): Transaction | null =>
	createBlocksTransaction(state, ({ block, blockAbove }) => {
		const level = readListLevel(block);
		if (level === null) {
			return block;
		}
		const levelAbove = blockAbove && readListLevel(blockAbove);
		const deepestLevel =
			levelAbove === null ? 0 : Math.min(levelAbove + 1, MAX_LIST_LEVEL);
		const canMove = direction === "in" ? level < deepestLevel : level > 0;
		return canMove
			? block.type.create(
					{ ...block.attrs, listLevel: level + (direction === "in" ? 1 : -1) },
					block.content,
				)
			: block;
	});
