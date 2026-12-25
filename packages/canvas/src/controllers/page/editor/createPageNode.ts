import type { PageDoc } from "@jiscribe/doc";
import type { Node } from "prosemirror-model";

import { pageSchema } from "./pageSchema";
import { readCachedBlockNode } from "./readCachedBlockNode";

/**
 * What is shown where the page has no block, there being none to put a caret in
 * otherwise. The document has no such paragraph, so it has no id.
 */
const emptyPageParagraph = pageSchema.nodes.paragraph.create();

/**
 * Builds the node a whole page is while it is on screen.
 *
 * @param page - The page as the document holds it; one with no block is shown as an
 *   empty paragraph, the same for every version of it
 */
export const createPageNode = ({
	headingNumbers = false,
	children,
}: PageDoc): Node =>
	pageSchema.topNodeType.create(
		{ headingNumbers },
		children.length === 0
			? emptyPageParagraph
			: children.map(readCachedBlockNode),
	);
