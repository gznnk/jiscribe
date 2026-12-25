import type { Node } from "prosemirror-model";

import { readBlockId } from "./followSelection";

type BlockLists = {
	/** The blocks before the person wrote. */
	base: readonly Node[];
	/** The blocks with what the person wrote. */
	mine: readonly Node[];
	/** The blocks of the version that came from outside meanwhile. */
	theirs: readonly Node[];
};

type MergedBlocks = {
	blocks: readonly Node[];
	/** Whether what the person wrote is in there; true where nothing was written. */
	isMineKept: boolean;
};

/** Where a run of blocks stands in a list, one after the other and unchanged; -1 where it does not. */
const findRun = (blocks: readonly Node[], run: readonly Node[]): number =>
	blocks.findIndex((_block, start) =>
		run.every((block, i) => blocks[start + i]?.eq(block)),
	);

/** Whether blocks already say what one run of them became, the ones it deleted gone too. */
const isRunIn = (
	blocks: readonly Node[],
	nextRun: readonly Node[],
	previousRun: readonly Node[],
): boolean => {
	const nextIds = new Set(nextRun.map(readBlockId));
	const deletedIds = new Set(
		previousRun.map(readBlockId).filter((id) => !nextIds.has(id)),
	);
	return (
		findRun(blocks, nextRun) >= 0 &&
		!blocks.some((block) => deletedIds.has(readBlockId(block)))
	);
};

/**
 * Puts what the person wrote into a version of the page that came from outside in the
 * meantime. What they wrote is one run of blocks; it goes in where the version still has
 * that run as it was, stays where the version says the same already, and is lost otherwise.
 */
export const mergePageBlocks = ({
	base,
	mine,
	theirs,
}: BlockLists): MergedBlocks => {
	const sharedLimit = Math.min(base.length, mine.length);
	let start = 0;
	while (start < sharedLimit && base[start].eq(mine[start])) {
		start++;
	}
	if (start === base.length && start === mine.length) {
		return { blocks: theirs, isMineKept: true };
	}
	let sharedAtEnd = 0;
	while (
		sharedAtEnd < sharedLimit - start &&
		base[base.length - 1 - sharedAtEnd].eq(mine[mine.length - 1 - sharedAtEnd])
	) {
		sharedAtEnd++;
	}
	// Blocks put in between two are found by the one in front of them.
	const isOnlyPutIn = start === base.length - sharedAtEnd;
	const runStart = isOnlyPutIn && start > 0 ? start - 1 : start;
	const runEnd =
		isOnlyPutIn && start === 0 ? start + 1 : base.length - sharedAtEnd;
	const run = base.slice(runStart, runEnd);
	const myRun = mine.slice(runStart, mine.length - (base.length - runEnd));
	if (isRunIn(theirs, myRun, run)) {
		return { blocks: theirs, isMineKept: true };
	}
	const theirStart = findRun(theirs, run);
	if (theirStart < 0) {
		return { blocks: theirs, isMineKept: false };
	}
	return {
		blocks: [
			...theirs.slice(0, theirStart),
			...myRun,
			...theirs.slice(theirStart + run.length),
		],
		isMineKept: true,
	};
};
