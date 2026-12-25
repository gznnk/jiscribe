import type { Node } from "prosemirror-model";
import type { EditorState } from "prosemirror-state";

const sumNodeSizes = (nodes: readonly Node[]): number =>
	nodes.reduce((sum, { nodeSize }) => sum + nodeSize, 0);

/**
 * Takes in another version of the page on screen. The run of blocks the two differ in is
 * replaced in one change and nothing around it, so what is selected there stays selected
 * and the elements stay where they are. Only a change of
 * `headingNumbers`, an attribute of the page itself, has ProseMirror make every element
 * anew.
 *
 * @param state - The state holding the page on screen
 * @param nextPageNode - The version to take in (createPageNode)
 * @returns The state holding that version; `state` itself when the two say the same,
 *   as when only one of the files spells a default out
 */
export const applyPageDoc = (
	state: EditorState,
	nextPageNode: Node,
): EditorState => {
	const { doc, tr: transaction } = state;
	const { headingNumbers } = nextPageNode.attrs;
	if (doc.attrs.headingNumbers !== headingNumbers) {
		transaction.setDocAttribute("headingNumbers", headingNumbers);
	}

	const blocks = doc.children;
	const nextBlocks = nextPageNode.children;
	const sharedLimit = Math.min(blocks.length, nextBlocks.length);
	let sharedAtStart = 0;
	while (
		sharedAtStart < sharedLimit &&
		blocks[sharedAtStart].eq(nextBlocks[sharedAtStart])
	) {
		sharedAtStart++;
	}
	let sharedAtEnd = 0;
	while (
		sharedAtEnd < sharedLimit - sharedAtStart &&
		blocks[blocks.length - 1 - sharedAtEnd].eq(
			nextBlocks[nextBlocks.length - 1 - sharedAtEnd],
		)
	) {
		sharedAtEnd++;
	}
	transaction.replaceWith(
		sumNodeSizes(blocks.slice(0, sharedAtStart)),
		sumNodeSizes(blocks.slice(0, blocks.length - sharedAtEnd)),
		nextBlocks.slice(sharedAtStart, nextBlocks.length - sharedAtEnd),
	);
	return transaction.docChanged ? state.apply(transaction) : state;
};
