import type { Node } from "prosemirror-model";

/** Where two lists of blocks differ: as many at the start and at the end are the same objects. */
export type ChangedRun = {
	start: number;
	/** The end of the run in the earlier list, exclusive. */
	previousEnd: number;
	/** The end of the run in the later list, exclusive. */
	nextEnd: number;
};

/**
 * Finds the one run of blocks outside of which a page is, object by object, the one before.
 * ProseMirror keeps the node of every block a change leaves alone, so what a letter needs
 * looked at is found at the cost of comparing references. Of two changes far apart the
 * blocks in between are in the run too.
 *
 * @returns An empty run at the end where nothing changed
 */
export const findChangedRun = (
	previousPageNode: Node,
	nextPageNode: Node,
): ChangedRun => {
	const previousBlocks = previousPageNode.children;
	const nextBlocks = nextPageNode.children;
	const sharedLimit = Math.min(previousBlocks.length, nextBlocks.length);
	let start = 0;
	while (start < sharedLimit && previousBlocks[start] === nextBlocks[start]) {
		start++;
	}
	let sharedAtEnd = 0;
	while (
		sharedAtEnd < sharedLimit - start &&
		previousBlocks[previousBlocks.length - 1 - sharedAtEnd] ===
			nextBlocks[nextBlocks.length - 1 - sharedAtEnd]
	) {
		sharedAtEnd++;
	}
	return {
		start,
		previousEnd: previousBlocks.length - sharedAtEnd,
		nextEnd: nextBlocks.length - sharedAtEnd,
	};
};
