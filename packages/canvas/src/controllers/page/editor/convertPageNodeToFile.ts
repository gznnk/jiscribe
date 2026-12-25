import type { CanvasDoc, PageDoc } from "@jiscribe/doc";
import { PageFeatures } from "@jiscribe/doc";
import type { Node } from "prosemirror-model";

import { isEmptyPageNode } from "./createPageNode";
import type { FileAttrs } from "./pageSchema";
import { readCachedNodeBlock } from "./readCachedNodeBlock";

/**
 * Builds the document a page is saved as, the way back from createPageNode. What is at
 * its default is left out, as the canvas's own way back does (canvasToDoc), `$schema`
 * among it.
 *
 * @param pageNode - The page, each of its blocks but the one of an empty page with an id
 */
export const convertPageNodeToFile = (pageNode: Node): CanvasDoc => {
	const { headingNumbers, pageId, pageMeta, fileMeta, background, view } =
		pageNode.attrs as FileAttrs;
	const page = {
		id: pageId,
		type: PageFeatures.type,
		...(pageMeta !== null && { meta: pageMeta }),
		...(headingNumbers && { headingNumbers }),
		children: isEmptyPageNode(pageNode)
			? []
			: pageNode.children.map(readCachedNodeBlock),
	} as PageDoc;
	return {
		version: 1,
		...(fileMeta !== null && { meta: fileMeta }),
		...(background !== null && { background }),
		...(view !== null && { view }),
		root: [page],
	};
};
