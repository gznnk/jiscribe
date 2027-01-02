// The states of the file on display that the person is told of for as long as they
// hold, and how they go up on the canvas.

import type { CanvasNoticesHandle } from "@jiscribe/canvas";

/**
 * Every kind of {@link FileState}. Each is also the id of the notice saying so: with
 * one id for them all, a person who minimized a failed save would not be shown that
 * the file has broken since
 */
export const fileStateKinds = [
	/** The file's text cannot be parsed, so what is drawn is the version before it */
	"file-broken",
	/** The host cannot read the file: gone, or not permitted */
	"file-unreadable",
	/** A write did not land, whether or not it is to be sent again */
	"save-failed",
] as const;

export type FileStateKind = (typeof fileStateKinds)[number];

/** What is wrong with the file on display, until it is resolved */
export type FileState = {
	kind: FileStateKind;
	/** What the person is told, in a sentence or two */
	message: string;
	/** What does not fit the message, one entry per line (the parser's findings) */
	details?: readonly string[];
};

/**
 * The state once no write is owed any more: a failed one no longer holds, while what
 * is wrong with the file itself does.
 *
 * @param fileState What is said now, null for nothing
 */
export const dropSaveFailed = (
	fileState: FileState | null,
): FileState | null => (fileState?.kind === "save-failed" ? null : fileState);

/**
 * Puts the state on the canvas as a notice that stays until it is resolved, and takes
 * down those of the other kinds.
 *
 * @param notices The canvas's notices, where the last state shown may still be up
 * @param fileState The state as it is now, null for nothing wrong. One already up is
 *   replaced in place, and stays minimized if the person minimized it
 */
export const showFileState = (
	notices: CanvasNoticesHandle,
	fileState: FileState | null,
): void => {
	for (const kind of fileStateKinds) {
		if (kind === fileState?.kind) {
			notices.show({
				id: kind,
				lifetime: "untilCleared",
				message: fileState.message,
				details: fileState.details,
			});
		} else {
			notices.clear(kind);
		}
	}
};
