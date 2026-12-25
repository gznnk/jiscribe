import type { ObjectDoc } from "@jiscribe/doc";
import type { Node } from "prosemirror-model";

import { convertNodeToBlock } from "./pageNodeConversion";

const blockByNode = new WeakMap<Node, ObjectDoc>();

/** Has the way back from a node give the block it was made from, in the file's own words. */
export const writeNodeBlockCache = (node: Node, block: ObjectDoc): void => {
	blockByNode.set(node, block);
};

/**
 * The block one node of a page is in the document (convertNodeToBlock), the same object
 * for as long as the node is not edited: that of the file it came from, if it came from
 * one. So a document handed over shares every block it leaves alone with the one before.
 * No block may be written to.
 */
export const readCachedNodeBlock = (node: Node): ObjectDoc => {
	const cachedBlock = blockByNode.get(node);
	if (cachedBlock !== undefined) {
		return cachedBlock;
	}
	const block = convertNodeToBlock(node);
	blockByNode.set(node, block);
	return block;
};
