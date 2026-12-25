import type { Node, NodeType } from "prosemirror-model";

import { pageSchema } from "./pageSchema";

const { codeBlock, hardBreak } = pageSchema.nodes;

/** Splits characters at each "\n", which becomes a line break with their marks. */
const splitAtLineBreaks = (inline: Node): Node[] => {
	const { text, marks } = inline;
	return text === undefined || !text.includes("\n")
		? [inline]
		: text
				.split(/(\n)/)
				.filter((part) => part !== "")
				.map((part) =>
					part === "\n"
						? hardBreak.create(null, null, marks)
						: pageSchema.text(part, marks),
				);
};

/**
 * Gives the text of a block as one of another type holds it: in code characters alone, a
 * line break among them, in a paragraph each "\n" a line break. Of the same length, to be
 * put in by one step. ProseMirror's own ways (`join`, `setBlockType`) take one for each
 * line, and quadratic time over them.
 */
export const convertBlockContent = (
	block: Node,
	blockType: NodeType,
): readonly Node[] => {
	if (blockType !== codeBlock) {
		return block.children.flatMap(splitAtLineBreaks);
	}
	const text = block.textBetween(0, block.content.size);
	return text === "" ? [] : [pageSchema.text(text)];
};
