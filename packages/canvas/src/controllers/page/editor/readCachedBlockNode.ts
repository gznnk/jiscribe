import type { ObjectDoc } from "@jiscribe/doc";
import type { Node } from "prosemirror-model";

import { convertBlockToNode } from "./pageNodeConversion";
import { writeNodeBlockCache } from "./readCachedNodeBlock";

const nodeByBlock = new WeakMap<ObjectDoc, Node>();

/**
 * The node of one block of a page (convertBlockToNode), the same one for as long as the
 * block is the same object. A version of the page that shares the blocks it leaves alone
 * is therefore converted, and told from the one on screen, at the cost of the blocks it
 * changed. A write in place to a block goes unnoticed.
 *
 * For as long as the node is not edited, the way back gives this very block
 * (readCachedNodeBlock).
 */
export const readCachedBlockNode = (block: ObjectDoc): Node => {
	const cachedNode = nodeByBlock.get(block);
	if (cachedNode !== undefined) {
		return cachedNode;
	}
	const node = convertBlockToNode(block);
	nodeByBlock.set(block, node);
	writeNodeBlockCache(node, block);
	return node;
};
