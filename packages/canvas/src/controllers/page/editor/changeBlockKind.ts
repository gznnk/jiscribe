import type { ParagraphKind } from "@jiscribe/doc";
import { isListParagraphKind } from "@jiscribe/doc";
import type { Node } from "prosemirror-model";

import { convertBlockContent } from "./convertBlockContent";
import { pageSchema } from "./pageSchema";
import { readBlockKind } from "./readBlockKind";

const { paragraph, codeBlock } = pageSchema.nodes;

/**
 * Makes a paragraph one of another kind, with its id, its `meta` and as many characters:
 * code has no marks, and only a list item that was one before has a level.
 *
 * @returns The block itself where it is of the kind already or no paragraph at all
 */
export const changeBlockKind = (block: Node, kind: ParagraphKind): Node => {
	const blockKind = readBlockKind(block);
	if (blockKind === null || blockKind === kind) {
		return block;
	}
	const { id, meta, listLevel } = block.attrs;
	if (kind === "code") {
		return codeBlock.create(
			{ id, meta },
			convertBlockContent(block, codeBlock),
		);
	}
	const isStillListItem =
		isListParagraphKind(kind) && isListParagraphKind(blockKind);
	return paragraph.create(
		{ id, meta, kind, listLevel: isStillListItem ? listLevel : 0 },
		convertBlockContent(block, paragraph),
	);
};
