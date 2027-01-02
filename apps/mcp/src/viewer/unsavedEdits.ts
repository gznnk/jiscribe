import type { CanvasDoc } from "@jiscribe/canvas";
import { diffCanvasDocs, type CanvasDocDiff } from "@jiscribe/doc";

import type { DocFile } from "./docFile";

/** Edits on screen that the host is not known to hold */
export type UnsavedEdits = {
	/**
	 * The text the host held when they were made, which is what a newer file drawn
	 * over them has to be told apart from. A merge starts from it unless that file
	 * shows one of the unanswered writes (findLandedWrite)
	 */
	baseText: string;
	/**
	 * Whether the person has been told they are lost, the host taking no more writes
	 * for the document. They are on screen all the same, and are saved should the
	 * document come back on display before another is drawn
	 */
	isLossSaid: boolean;
	/**
	 * The writes made on top of baseText that no answer came back for, oldest first.
	 * The file may hold any one of them, or none
	 */
	unansweredWrites: readonly DocFile[];
};

/**
 * How many unanswered writes are kept, each being a whole document. The oldest are the
 * ones kept, since the one to have landed is most likely the one the connection was
 * lost under: nothing sent after it gets through
 */
export const MAX_UNANSWERED_WRITES = 10;

/**
 * Starts the record of edits just made.
 *
 * @param baseText The text the host holds, which they are made on
 */
export const createUnsavedEdits = (baseText: string): UnsavedEdits => ({
	baseText,
	isLossSaid: false,
	unansweredWrites: [],
});

/**
 * Notes a write that no answer came back for.
 *
 * @param unsavedEdits The edits it was to save, left as they are
 * @param writtenFile What was sent. The same text sent again is noted once
 * @returns The edits with the write noted, or the ones given once there are
 *   MAX_UNANSWERED_WRITES
 */
export const addUnansweredWrite = (
	unsavedEdits: UnsavedEdits,
	writtenFile: DocFile,
): UnsavedEdits =>
	unsavedEdits.unansweredWrites.length >= MAX_UNANSWERED_WRITES ||
	findUnansweredWrite(unsavedEdits, writtenFile.text) !== null
		? unsavedEdits
		: {
				...unsavedEdits,
				unansweredWrites: [...unsavedEdits.unansweredWrites, writtenFile],
			};

/**
 * Tells which unanswered write put a text into the file.
 *
 * @param unsavedEdits null while no edit is owed, which has none
 * @param fileText What the file is seen to hold
 * @returns null when none of them did
 */
export const findUnansweredWrite = (
	unsavedEdits: UnsavedEdits | null,
	fileText: string,
): DocFile | null =>
	unsavedEdits?.unansweredWrites.find(({ text }) => text === fileText) ?? null;

/**
 * What a diff says of the objects both documents hold and of the documents themselves,
 * a key for each part that can change on its own: a field of an object, the container
 * it is in, the order of a container's members, a field of the document.
 */
const collectChangedParts = (diff: CanvasDocDiff): Set<string> => {
	const parts: (string | null)[][] = [
		...diff.changed.flatMap(({ id, keys }) =>
			keys.map((key) => ["objectField", id, key]),
		),
		...diff.moved.map(({ id }) => ["parent", id]),
		...diff.reordered.map(({ containerId }) => ["order", containerId]),
		...diff.fields.map(({ key }) => ["docField", key]),
	];
	return new Set(parts.map((part) => JSON.stringify(part)));
};

/**
 * Tells which unanswered write a newer file was made on top of, by what the write
 * changed. A shape it deleted being there rules it out: another writer has no reason
 * to put one back. Otherwise the file has to show no fewer of its changes than parts that are as
 * they were before it: another writer may have put some back, or come to the same on
 * its own. What has been changed to something else, or deleted, since tells nothing.
 *
 * @param unansweredWrites Oldest first; of two the file shows equally, the older
 * @param baseDoc What the file held before any of them (UnsavedEdits' baseText)
 * @param newerDoc The newer file, which holds none of their texts as sent
 * @returns null when the file shows none of them
 */
export const findLandedWrite = (
	unansweredWrites: readonly DocFile[],
	baseDoc: CanvasDoc,
	newerDoc: CanvasDoc,
): DocFile | null => {
	if (unansweredWrites.length === 0) {
		return null;
	}
	const partsOffBase = collectChangedParts(diffCanvasDocs(baseDoc, newerDoc));
	let landedWrite: DocFile | null = null;
	let highestLead = -1;
	for (const write of unansweredWrites) {
		const written = diffCanvasDocs(baseDoc, write.doc);
		const sinceWrite = diffCanvasDocs(write.doc, newerDoc);
		const deletedIds = new Set(written.removed.map(({ id }) => id));
		if (sinceWrite.added.some(({ id }) => deletedIds.has(id))) {
			continue;
		}
		const deletedSinceIds = new Set(sinceWrite.removed.map(({ id }) => id));
		const partsOffWrite = collectChangedParts(sinceWrite);
		let asWrittenCount =
			deletedIds.size +
			written.added.filter(({ id }) => !deletedSinceIds.has(id)).length;
		let asBeforeCount = 0;
		for (const part of collectChangedParts(written)) {
			const isOffBase = partsOffBase.has(part);
			const isOffWrite = partsOffWrite.has(part);
			if (isOffBase && !isOffWrite) {
				asWrittenCount += 1;
			} else if (isOffWrite && !isOffBase) {
				asBeforeCount += 1;
			}
		}
		const lead = asWrittenCount - asBeforeCount;
		if (asWrittenCount > 0 && lead > highestLead) {
			landedWrite = write;
			highestLead = lead;
		}
	}
	return landedWrite;
};
