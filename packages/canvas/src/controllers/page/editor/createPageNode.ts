import type { PageDoc, ParagraphDoc } from "@jiscribe/doc";
import type { Node } from "prosemirror-model";

import { pageSchema } from "./pageSchema";
import { readCachedBlockNode } from "./readCachedBlockNode";

/**
 * Builds the node a whole page is while it is on screen.
 *
 * @param page - The page as the document holds it
 * @param readEmptyPageParagraph - Gives the paragraph shown where the page has no block,
 *   there being none to put a caret in otherwise; asked then alone. The document does not
 *   get it
 */
export const createPageNode = (
	{ headingNumbers = false, children }: PageDoc,
	readEmptyPageParagraph: () => ParagraphDoc,
): Node => {
	const blocks = children.length === 0 ? [readEmptyPageParagraph()] : children;
	return pageSchema.topNodeType.create(
		{ headingNumbers },
		blocks.map(readCachedBlockNode),
	);
};
