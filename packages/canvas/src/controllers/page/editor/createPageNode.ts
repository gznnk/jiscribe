import type { CanvasDoc } from "@jiscribe/doc";
import { readPage } from "@jiscribe/doc";
import type { Node } from "prosemirror-model";

import type { FileAttrs } from "./pageSchema";
import { pageSchema } from "./pageSchema";
import { readCachedBlockNode } from "./readCachedBlockNode";

/**
 * What is shown where the page has no block, there being none to put a caret in
 * otherwise. The document has no such paragraph, so it has no id until it is written in.
 */
const emptyPageParagraph = pageSchema.nodes.paragraph.create();

/**
 * Whether the node is the page with no block, nothing having been written on it.
 *
 * @param pageNode - A page (createPageNode), edited since or not
 */
export const isEmptyPageNode = (pageNode: Node): boolean =>
	pageNode.childCount === 1 && pageNode.firstChild!.eq(emptyPageParagraph);

/**
 * Builds the node a whole page document is while it is on screen.
 *
 * @param file - The document, whose root is a page; one with no block is shown as an
 *   empty paragraph, the same for every version of it
 */
export const createPageNode = (file: CanvasDoc): Node => {
	const page = readPage(file);
	if (page === null) {
		throw new Error("the document is no page document");
	}
	const attrs: FileAttrs = {
		headingNumbers: page.headingNumbers ?? false,
		pageId: page.id,
		pageMeta: page.meta ?? null,
		fileMeta: file.meta ?? null,
		background: file.background ?? null,
		view: file.view ?? null,
	};
	return pageSchema.topNodeType.create(
		attrs,
		page.children.length === 0
			? emptyPageParagraph
			: page.children.map(readCachedBlockNode),
	);
};
