import { type Node, Slice } from "prosemirror-model";
import type { Transaction } from "prosemirror-state";
import { ReplaceStep } from "prosemirror-transform";

import { pageSchema } from "../pageSchema";

const { codeBlock, paragraph } = pageSchema.nodes;

/**
 * Puts blocks into a paragraph, both ends of them going on in it: the first in the text
 * before the place, the text behind it in the last. Behind several of which the last is
 * code, that text stays a paragraph of the kind it is, in the format it has.
 *
 * @param position - A place in a paragraph, no block of code
 * @param slice - Blocks open at both ends, one or more
 */
export const placeOpenSlice = (
	transaction: Transaction,
	position: number,
	slice: Slice,
): Transaction => {
	const $position = transaction.doc.resolve(position);
	const { content } = slice;
	if (
		content.childCount === 1 ||
		(content.lastChild as Node).type !== codeBlock ||
		position === $position.end()
	) {
		return transaction.step(new ReplaceStep(position, position, slice));
	}
	const { kind, listLevel } = $position.parent.attrs;
	return transaction
		.split(position, 1, [{ type: paragraph, attrs: { kind, listLevel } }])
		.step(new ReplaceStep(position, position + 1, new Slice(content, 1, 0)));
};
