import type { CanvasDoc } from "@jiscribe/canvas";

import { createWrittenFile, isSameDrawing, type DocFile } from "./docFile";

/** Edits on screen that the host is not known to hold */
export type UnsavedEdits = {
	/**
	 * The text the host held when they were made, which is what a newer file drawn
	 * over them has to be told apart from (and a merge would start from)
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
 * The text to merge the edits on screen onto a newer file from.
 *
 * Taken back, they leave the drawing at their base, from where the undo would count
 * for nothing; but the newer file may be made on a write that got no answer. From the
 * last of those the undo is an edit, and one the file has already where none landed.
 *
 * @param syncedFile What the host was last known to hold
 */
export const pickMergeBaseText = (
	{ baseText, unansweredWrites }: UnsavedEdits,
	docOnScreen: CanvasDoc,
	syncedFile: DocFile | null,
): string => {
	const lastUnansweredWrite = unansweredWrites.at(-1);
	return lastUnansweredWrite !== undefined &&
		syncedFile?.text === baseText &&
		isSameDrawing(createWrittenFile(docOnScreen), syncedFile)
		? lastUnansweredWrite.text
		: baseText;
};
