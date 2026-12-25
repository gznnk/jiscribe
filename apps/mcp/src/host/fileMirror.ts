// The one file on display, and the two directions it moves in.
//
// The source of truth is the .jis in the workspace. An AI tool or another editor
// rewriting it is picked up by the watch and mirrored into the windows (or at once
// through syncOpenFile, for a screen tool that cannot wait for the poll); a person's
// save comes back the other way through writeOpenFile, under the same per-file lock
// the tools take and naming the revision it replaces, so neither side lands on top
// of the other without noticing.
//
// The text last handed out is remembered so that our own write, read back by the
// watch a moment later, is recognised as already known and says nothing — reloading
// the canvas under the person who just saved it is what that would otherwise do.
//
// A .jis.png / .jis.svg on display is mirrored as the document it carries, in the
// form readCanvasImageDocText gives (trimmed, one line break after it): that is
// the file's "text" everywhere below, revisions included. A person's save of one
// is drawn afresh and written as the drawing with the text sent embedded, or not
// written at all. One carrying a page document, which cannot be drawn, is never
// sent: the windows are told that it cannot be shown (PAGE_IMAGE_DISPLAY_REFUSAL).
//
// A write refused because the file has moved on promises the window the newer file,
// which it merges its edits onto. The watch cannot keep that promise alone — a
// change undone before it polls is never seen — so the refusal hands out what it
// read itself, and a file that holds the named revision again by the time it is
// looked at is written rather than refused.

import { unwatchFile, watchFile } from "node:fs";
import { mkdir, readFile } from "node:fs/promises";
import path from "node:path";

import {
	isPageDocument,
	PAGE_PICTURE_REFUSAL,
	type CanvasDoc,
} from "@jiscribe/doc";
import {
	embedCanvasImageSourceText,
	formatParseResult,
	imageFormatOfPath,
	isCanvasImageName,
	isErrnoWithCode,
	prepareAtomicWrite,
	readCanvasImageDocText,
	readFileSnapshot,
	type CanvasImageFormat,
	type FileSnapshot,
} from "@jiscribe/doc-tools/file";

import type {
	DrawDocImageOutcome,
	OpenFileOptions,
	ViewerWrite,
	WriteOpenFileOutcome,
} from "./canvasHostTypes";
import { calcDocRevision } from "./docRevision";
import { PAGE_IMAGE_DISPLAY_REFUSAL } from "./pageImageDisplayRefusal";
import { resolveWorkspacePathReal } from "./workspacePaths";
import { canvasParser } from "../canvasDefinitions";
import type { CanvasHostServerMessage } from "../shared/canvasHostProtocol";

/**
 * Interval at which the target file is watched. Polling, because inotify does not
 * always arrive on WSL or across a network file system. Only ever one file is
 * being watched, so the load at this interval is negligible
 */
const WATCH_INTERVAL_MS = 300;

/**
 * How long a read keeps looking at a file that will not hold still — caught half
 * written, or (for a person's write) rewritten under it with the text it already
 * held — before it settles on what it saw last. A person's write holds the file's
 * lock all the while, so the tools wait on it too
 */
const SETTLE_TIMEOUT_MS = 500;

/** How long a read that has not settled waits before it looks again */
const SETTLE_RETRY_MS = 25;

/**
 * Reads a file with the identity it was read under (see readFileSnapshot),
 * answering null for one that does not exist. Any other failure (no permission, a
 * directory) is thrown: a file that is there but cannot be read is not one to
 * write over.
 *
 * @param file The file to read (absolute path)
 */
const readSnapshotIfExists = async (
	file: string,
): Promise<FileSnapshot | null> => {
	try {
		return await readFileSnapshot(file);
	} catch (error) {
		if (isErrnoWithCode(error, "ENOENT")) {
			return null;
		}
		throw error;
	}
};

/**
 * Whether a text read from the file may be a writer caught part of the way
 * through: it does not even get past the syntax. A document that parses but breaks
 * the schema is finished and wrong, and waiting would not change it.
 *
 * The parser's syntax stage alone: it answers `syntax-error` exactly when
 * `JSON.parse` throws, and the validation after it is not needed here. Kept to
 * that by isPossiblyHalfWritten.test.ts.
 *
 * @param text The text as read
 */
export const isPossiblyHalfWritten = (text: string): boolean => {
	try {
		JSON.parse(text);
		return false;
	} catch {
		return true;
	}
};

const waitMs = async (delayMs: number): Promise<void> => {
	await new Promise((resolve) => setTimeout(resolve, delayMs));
};

/** When a read starting now stops looking again at a file that will not hold still */
const calcSettleDeadline = (): number => Date.now() + SETTLE_TIMEOUT_MS;

/**
 * The format of the file on display when it is an image carrying its diagram,
 * whose text is the document it carries; null for a canvas file, whose text is
 * its contents
 *
 * @param relPath The file, relative to the workspace root
 */
const imageFormatOnDisplay = (relPath: string): CanvasImageFormat | null =>
	isCanvasImageName(relPath) ? imageFormatOfPath(relPath) : null;

/**
 * Whether the text an image carries is a page document. One the parser refuses is
 * not, so it reaches the windows and is shown as broken, like any other
 */
const isPageDocText = (docText: string): boolean => {
	const parsed = canvasParser.parse(docText);
	return parsed.kind === "ok" && isPageDocument(parsed.doc);
};

/** One read of the file on display, once the looks at it have settled */
type OpenFileRead =
	{ kind: "read"; text: string } | { kind: "unreadable"; reason: string };

/**
 * One look at the file on display. `no-document` is an image that was read but
 * gave no document: one caught part of the way through a write looks the same,
 * so it is looked at again before the windows are told
 */
type OpenFileLook = OpenFileRead | { kind: "no-document"; reason: string };

/** What a person's save of an image comes to before it is written */
type ViewerImageDrawing =
	/** The image to write, and its text as a read of it gives it back */
	| { kind: "drawn"; image: Uint8Array; docText: string }
	| { kind: "failed"; message: string };

/** What the windows hold once syncOpenFile has passed the file on display on */
export type OpenFileSyncOutcome =
	/** The text under this revision, of relPath, is the last the windows were sent */
	| { kind: "synced"; relPath: string; revision: string }
	/** The file cannot be read, and the windows have been told why */
	| { kind: "unreadable"; relPath: string; reason: string }
	/**
	 * No file is on display, or it was switched while being read; there is no
	 * text to hold the windows to
	 */
	| { kind: "none" };

export type FileMirrorOptions = {
	/** What the paths on display are relative to (absolute path) */
	workspaceRoot: string;
	/** Sends one frame to every open window */
	broadcast: (message: CanvasHostServerMessage) => void;
	/**
	 * Runs one file's task with the tasks queued ahead of it for that file, so a
	 * write from the viewer and a rewrite from an AI tool never overlap
	 *
	 * @param filePath The file the task touches (absolute path)
	 * @param task What to run once the file is free
	 */
	withFileLock: <T>(filePath: string, task: () => Promise<T>) => Promise<T>;
	/**
	 * Asks the windows to write out the edits they are still holding, and waits.
	 * Called before the file on display changes, since a write is taken only for
	 * the file that is on display when it arrives
	 */
	flushEdits: () => Promise<void>;
	/**
	 * Told of a person's save once it has landed: after the rename, still under
	 * the file's lock, before the windows are told. Called synchronously and must
	 * stay that way, take no lock and do no I/O: it runs inside the lock, which
	 * cannot be taken again from there without every later call on the file
	 * waiting for ever. A throw is written to stderr and the save stands
	 */
	onViewerWrite?: (write: ViewerWrite) => void;
	/**
	 * Draws a person's save of the image on display (see CanvasHost's
	 * drawDocImage, whose request and outcome it takes), putting the drawer up
	 * first when none is. Called under the file's lock; without it such a save
	 * fails, writing nothing
	 */
	drawImage?: (request: {
		doc: CanvasDoc;
		docDirPath: string;
		format: CanvasImageFormat;
	}) => Promise<DrawDocImageOutcome>;
};

export type FileMirror = {
	/** The file on display (relative to workspaceRoot), or null when none is set */
	getOpenPath: () => string | null;
	/**
	 * Puts a file on display: reads it, tells the windows, and watches it from then
	 * on. Calls are taken one at a time in the order they are made, and one
	 * overtaken by a newer call drops out rather than landing after it.
	 *
	 * @param relPath The file to show, relative to workspaceRoot. One that cannot
	 *   be read is still the file on display, with the reason sent to the windows
	 * @param options How to show it; omitted, editable (see OpenFileOptions). A
	 *   call overtaken by a newer one leaves the newer call's choice standing
	 */
	openFile: (relPath: string, options?: OpenFileOptions) => Promise<void>;
	/**
	 * Takes in one write from the viewer: the file on display, at the revision the
	 * window that wrote it was last given.
	 *
	 * @param relPath The file to write, relative to workspaceRoot
	 * @param body The document text, read as UTF-8 to be parsed. A canvas file is
	 *   written these bytes; an image is written a fresh drawing of the document
	 *   with the text embedded, trimmed (drawImage), or nothing when it cannot be
	 *   drawn
	 * @param ifMatch The revision this write replaces: of the file's text, or of
	 *   the document an image carries. With body the very text it names, nothing is
	 *   written, and the outcome says whether the file has moved on to another text:
	 *   one that is gone has not
	 * @returns What became of it. A path leading out of the workspace, or a write
	 *   that fails, is thrown rather than returned
	 */
	writeOpenFile: (
		relPath: string,
		body: Buffer,
		ifMatch: string,
	) => Promise<WriteOpenFileOutcome>;
	/**
	 * Reads the file on display now, rather than at the watch's next poll, and
	 * sends the windows what changed since they were last told — through the
	 * watch's own path, so the two never send the same text twice.
	 *
	 * @returns The revision the windows now hold, for a request to name so the
	 *   window can tell it has drawn that text before answering
	 */
	syncOpenFile: () => Promise<OpenFileSyncOutcome>;
	/**
	 * The frame that opens what is on display, for a window that has just connected.
	 *
	 * @returns null when no file is on display, or when the one on display could not
	 *   be read — there is nothing to open in either case
	 */
	calcOpenCanvasMessage: () => CanvasHostServerMessage | null;
	/** Stops watching, for a host that is being torn down */
	stopWatching: () => void;
};

/**
 * What a look at the file a write is to replace found: that the write may land, with
 * what the file holds now (null for none), or why it is refused
 */
type WriteTargetLook =
	| {
			kind: "replaceable";
			snapshot: FileSnapshot | null;
			text: string | null;
	  }
	| Extract<
			WriteOpenFileOutcome,
			{ kind: "image-without-doc" | "image-with-page" | "revision-mismatch" }
	  >;

/**
 * Creates the mirror between the file on display and the windows showing it.
 *
 * @param options Where the workspace is, how to reach the windows, and the gate
 *   every write goes through
 */
export const createFileMirror = (options: FileMirrorOptions): FileMirror => {
	const { workspaceRoot, broadcast, withFileLock } = options;

	// The file on display, and the text last handed out as its content
	let openPath: string | null = null;
	// Whether the file on display is shown view-only, as its openFile asked. Set
	// with openPath, and sent on every doc frame for it
	let isViewOnly = false;
	let lastKnownText: string | null = null;
	// The revision of lastKnownText, so that the two are never out of step. Set
	// through recordKnownText / clearKnownText alone
	let lastKnownRevision: string | null = null;
	let watchedFile: string | null = null;
	// Reads of the file are numbered as they start, and one is taken only while no
	// read started after it has been. Two reads in the air (the watch's and a
	// write's) can finish in either order, and the one to finish last did not
	// necessarily see the file last
	let readCount = 0;
	let takenReadNumber = 0;

	/** Numbers a read of the open file, just before it starts */
	const beginRead = (): number => {
		readCount += 1;
		return readCount;
	};

	/**
	 * Claims a read's result as the newest word on the file.
	 *
	 * @param readNumber What beginRead gave the read
	 * @returns false when a read started after it has already been taken, and what
	 *   it found is to be dropped
	 */
	const takeRead = (readNumber: number): boolean => {
		if (readNumber < takenReadNumber) {
			return false;
		}
		takenReadNumber = readNumber;
		return true;
	};

	/**
	 * Reads the file on display until what it finds may be taken as finished, or
	 * until the deadline has passed and what it saw last is taken as it is. Every
	 * look is numbered on its own, so the one returned competes with the reads made
	 * meanwhile as the look it was, not as the first.
	 *
	 * @param read One look at the file
	 * @param isUnsettled Whether a look caught the file part of the way through a
	 *   write, and is worth looking past
	 * @param settleDeadline From calcSettleDeadline. Passed in, so that a caller
	 *   that looks again for reasons of its own spends the same time on it
	 * @returns What the last look found, with the number beginRead gave it
	 */
	const readUntilSettled = async <T>(
		read: () => Promise<T>,
		isUnsettled: (result: T) => boolean,
		settleDeadline: number,
	): Promise<{ readNumber: number; result: T }> => {
		for (;;) {
			const isLastLook = Date.now() >= settleDeadline;
			const readNumber = beginRead();
			const result = await read();
			if (isLastLook || !isUnsettled(result)) {
				return { readNumber, result };
			}
			await waitMs(SETTLE_RETRY_MS);
		}
	};

	/**
	 * Records the text the open file is now believed to hold.
	 *
	 * @param text The text as it was read or written
	 * @returns Its revision, which is what the viewer is given alongside it
	 */
	const recordKnownText = (text: string): string => {
		lastKnownText = text;
		lastKnownRevision = calcDocRevision(text);
		return lastKnownRevision;
	};

	/** Forgets the text, for a file that cannot be read at all */
	const clearKnownText = (): void => {
		lastKnownText = null;
		lastKnownRevision = null;
	};

	/**
	 * Passes a text read from the file on display on to the windows, unless they
	 * have it already or a newer read has spoken for the file since.
	 *
	 * @param readNumber What beginRead gave the read the text came from
	 */
	const passOnReadText = (
		relPath: string,
		readNumber: number,
		text: string,
	): void => {
		if (relPath !== openPath || !takeRead(readNumber)) {
			return;
		}
		if (text === lastKnownText) {
			return;
		}
		broadcast({
			type: "docChanged",
			relPath,
			docText: text,
			revision: recordKnownText(text),
			viewOnly: isViewOnly,
		});
	};

	/**
	 * Tells the windows why the file cannot be shown
	 *
	 * @param viewOnly What the docError carries, as for lookAtOpenFile
	 * @returns The read this comes to, carrying the reason
	 */
	const tellUnreadable = (
		relPath: string,
		reason: string,
		viewOnly: boolean,
	): OpenFileRead => {
		broadcast({ type: "docError", relPath, message: reason, viewOnly });
		return { kind: "unreadable", reason };
	};

	/**
	 * Takes one look at the file on display. When it cannot be read, the viewer is
	 * told why and the reason is returned rather than thrown: the AI side hears of
	 * it through the tool that asked, if any. An image carrying a page document is
	 * answered the same way. An image that gives no document is not told of here
	 * (see settleNoDocument).
	 *
	 * @param viewOnly What the docError carries: an openFile's own choice, which
	 *   is not yet isViewOnly while it reads
	 */
	const lookAtOpenFile = async (
		relPath: string,
		viewOnly: boolean,
	): Promise<OpenFileLook> => {
		const absolutePath = path.resolve(workspaceRoot, relPath);
		const imageFormat = imageFormatOnDisplay(relPath);
		try {
			if (imageFormat === null) {
				return { kind: "read", text: await readFile(absolutePath, "utf8") };
			}
			const docText = readCanvasImageDocText(
				await readFile(absolutePath),
				imageFormat,
			);
			if (docText === null) {
				return {
					kind: "no-document",
					reason: `no jiscribe document can be taken out of ${relPath}`,
				};
			}
			// What the windows were sent of this image is no page document, so a look
			// that finds the same again parses nothing
			const isAlreadySent = relPath === openPath && docText === lastKnownText;
			return !isAlreadySent && isPageDocText(docText)
				? tellUnreadable(relPath, PAGE_IMAGE_DISPLAY_REFUSAL, viewOnly)
				: { kind: "read", text: docText };
		} catch (error) {
			const reason = error instanceof Error ? error.message : String(error);
			return tellUnreadable(relPath, reason, viewOnly);
		}
	};

	/**
	 * Whether a look is worth looking past: an image that gave no document, or a
	 * text the caller takes for one caught half way through a write
	 *
	 * @param isHalfWrittenText Whether a text read is such a one
	 */
	const isUnsettledLook = (
		look: OpenFileLook,
		isHalfWrittenText: (text: string) => boolean,
	): boolean =>
		look.kind === "no-document" ||
		(look.kind === "read" && isHalfWrittenText(look.text));

	/**
	 * Takes the last look as the read it comes to: an image still giving no
	 * document is unreadable, and the windows are told why now, once
	 *
	 * @param viewOnly What the docError carries, as for lookAtOpenFile
	 */
	const settleNoDocument = (
		relPath: string,
		look: OpenFileLook,
		viewOnly: boolean,
	): OpenFileRead => {
		if (look.kind !== "no-document") {
			return look;
		}
		return tellUnreadable(relPath, look.reason, viewOnly);
	};

	/**
	 * Reads the file on display again and passes what changed on to the windows:
	 * what the watch does on every poll, and what syncOpenFile does on demand.
	 * Outside the lock like the rest of the watch: the lock would hold the tools
	 * and a person's write up behind a read, and the numbering keeps a look that
	 * is overtaken meanwhile from being taken.
	 *
	 * @param relPath The file on display when the read was asked for
	 * @returns What the read found, which a newer read may have overtaken
	 */
	const refreshOpenFile = async (relPath: string): Promise<OpenFileRead> => {
		// Held back until the file parses or the time runs out, so that a writer
		// caught half way through does not flash the broken-file error for a poll
		const { readNumber, result: lastLook } = await readUntilSettled(
			async () => await lookAtOpenFile(relPath, isViewOnly),
			(look) =>
				openPath === relPath && isUnsettledLook(look, isPossiblyHalfWritten),
			calcSettleDeadline(),
		);
		const read = settleNoDocument(relPath, lastLook, isViewOnly);
		if (read.kind === "read") {
			passOnReadText(relPath, readNumber, read.text);
			return read;
		}
		// The windows have just been told the file cannot be read, so the same text
		// coming back is news to them and has to be sent. Left alone if a newer read
		// or a person's write has spoken for the file meanwhile
		if (openPath === relPath && takeRead(readNumber)) {
			clearKnownText();
		}
		return read;
	};

	/**
	 * Draws a person's save of the image on display and embeds the text they sent
	 * in the drawing, trimmed, so that a read of the image gives back the text the
	 * window holds (see readCanvasImageDocText).
	 *
	 * @param doc The document the text parsed to, which is what is drawn
	 * @param sentText The text the window sent
	 * @param docDirPath The image's own directory, which image `src`s are read from
	 */
	const drawViewerImage = async (
		doc: CanvasDoc,
		sentText: string,
		format: CanvasImageFormat,
		docDirPath: string,
	): Promise<ViewerImageDrawing> => {
		if (isPageDocument(doc)) {
			return { kind: "failed", message: PAGE_PICTURE_REFUSAL };
		}
		if (options.drawImage === undefined) {
			return { kind: "failed", message: "nothing here can draw the image" };
		}
		const drawn = await options.drawImage({ doc, docDirPath, format });
		if (!drawn.ok) {
			return { kind: "failed", message: drawn.reason };
		}
		let image: Uint8Array;
		try {
			image = embedCanvasImageSourceText(drawn.image, format, sentText.trim());
		} catch (error) {
			const reason = error instanceof Error ? error.message : String(error);
			return { kind: "failed", message: reason };
		}
		const docText = readCanvasImageDocText(image, format);
		if (docText === null) {
			return {
				kind: "failed",
				message:
					"the drawn image does not carry the document it was drawn from",
			};
		}
		return { kind: "drawn", image, docText };
	};

	const stopWatching = (): void => {
		if (watchedFile !== null) {
			unwatchFile(watchedFile);
			watchedFile = null;
		}
	};

	const startWatching = (relPath: string): void => {
		stopWatching();
		const absolutePath = path.resolve(workspaceRoot, relPath);
		watchedFile = absolutePath;
		watchFile(absolutePath, { interval: WATCH_INTERVAL_MS }, () => {
			// A firing right after a switch can still point at the old target
			if (openPath !== relPath) {
				return;
			}
			void refreshOpenFile(relPath);
		});
	};

	/**
	 * The openFile queued last, which the next call waits on. Without it two calls
	 * interleave over their reads, and the file on display ends up paired with the
	 * other one's text and watch
	 */
	let openFileChain: Promise<void> = Promise.resolve();

	/** How many openFile calls have been made, which names the newest of them */
	let openFileCallCount = 0;

	return {
		getOpenPath: () => openPath,
		openFile: (relPath, openOptions) => {
			const viewOnly = openOptions?.viewOnly ?? false;
			openFileCallCount += 1;
			const callNumber = openFileCallCount;
			// A call overtaken while it waited has nothing left to say: the file the
			// newer call names is the one to end up on display
			const isNewestCall = (): boolean => callNumber === openFileCallCount;
			const run = async (): Promise<void> => {
				if (!isNewestCall()) {
					return;
				}
				// The windows may still be holding a person's edits on the save debounce,
				// and the write those edits are about to go out as is refused once the
				// file on display has moved on (the file API takes a write only for that
				// file). So they are asked for while the old path is still the open one
				if (openPath !== null && openPath !== relPath) {
					await options.flushEdits();
					if (!isNewestCall()) {
						return;
					}
				}
				// A canvas file is shown as it is read, broken or not; only an image
				// giving no document is looked at again, as one caught being written
				const { result: lastLook } = await readUntilSettled(
					async () => await lookAtOpenFile(relPath, viewOnly),
					(look) => isNewestCall() && isUnsettledLook(look, () => false),
					calcSettleDeadline(),
				);
				if (!isNewestCall()) {
					return;
				}
				const read = settleNoDocument(relPath, lastLook, viewOnly);
				// Only now is this the file on display: until here a write for the file
				// still showing is taken, and one for this file is not
				openPath = relPath;
				isViewOnly = viewOnly;
				startWatching(relPath);
				// A read still in the air is of the file displayed until now, and is not
				// to be taken for this one
				takeRead(beginRead());
				if (read.kind === "unreadable") {
					clearKnownText();
					return;
				}
				broadcast({
					type: "openCanvas",
					relPath,
					docText: read.text,
					revision: recordKnownText(read.text),
					viewOnly,
				});
			};
			const queued = openFileChain.then(run, run);
			openFileChain = queued.then(
				() => undefined,
				() => undefined,
			);
			return queued;
		},
		writeOpenFile: async (relPath, body, ifMatch) => {
			return await withFileLock(
				path.resolve(workspaceRoot, relPath),
				async (): Promise<WriteOpenFileOutcome> => {
					// Read again under the lock: the file on display may have moved on
					// while this write waited its turn
					if (relPath !== openPath) {
						return { kind: "not-open" };
					}
					// The tools re-parse before they write and so does this route: a
					// window must not be able to leave a file the tools refuse to load
					const writtenText = body.toString("utf8");
					const parsed = canvasParser.parse(writtenText);
					if (parsed.kind !== "ok") {
						return { kind: "invalid-doc", message: formatParseResult(parsed) };
					}
					const resolvedFile = await resolveWorkspacePathReal(
						workspaceRoot,
						relPath,
					);
					const imageFormat = imageFormatOnDisplay(relPath);
					/**
					 * The text of what a look found: the file's contents, or the
					 * document an image carries (null when it carries none)
					 */
					const readSnapshotText = (snapshot: FileSnapshot): string | null =>
						imageFormat === null
							? snapshot.contents.toString("utf8")
							: readCanvasImageDocText(snapshot.contents, imageFormat);
					/** Looks at what the write would replace, or refuses it over that */
					const lookAtFile = async (
						settleDeadline: number,
					): Promise<WriteTargetLook> => {
						// What the file holds is read rather than taken from lastKnownText:
						// a tool's write is on disk before the watch (which polls) has told
						// anyone, and comparing against what was last handed out would let
						// this write land on top of it. Refused over a writer caught half
						// way through, the window would be sent that half, and nothing
						// after it when the writer finishes with the text the window
						// already has
						const { readNumber, result: snapshot } = await readUntilSettled(
							async () => await readSnapshotIfExists(resolvedFile),
							(result) => {
								if (result === null) {
									return false;
								}
								const text = readSnapshotText(result);
								return (
									text === null ||
									(ifMatch !== calcDocRevision(text) &&
										isPossiblyHalfWritten(text))
								);
							},
							settleDeadline,
						);
						// A file that is gone holds nothing this write could overwrite, so
						// it is let through rather than refused over a revision there is
						// none of
						if (snapshot === null) {
							return { kind: "replaceable", snapshot, text: null };
						}
						const text = readSnapshotText(snapshot);
						// An image that held no document all the while is not one to
						// write over, and asking again would only wait the same way
						if (text === null) {
							return { kind: "image-without-doc" };
						}
						const currentRevision = calcDocRevision(text);
						if (ifMatch !== currentRevision) {
							// Not handed out: the watch tells the windows why it is not
							// shown
							if (imageFormat !== null && isPageDocText(text)) {
								return { kind: "image-with-page" };
							}
							passOnReadText(relPath, readNumber, text);
							return { kind: "revision-mismatch", revision: currentRevision };
						}
						return { kind: "replaceable", snapshot, text };
					};
					// The very text the revision names asks only whether the file has moved
					// on from it. Written, it would put back a file that is gone and draw
					// an image over
					if (calcDocRevision(writtenText) === ifMatch) {
						const look = await lookAtFile(calcSettleDeadline());
						return look.kind === "replaceable"
							? { kind: "written", revision: ifMatch }
							: look;
					}
					// What goes on disk, and the text a read of it gives back: an image
					// is the drawing with the text sent embedded, drawn once and kept
					// for every look below
					let contents: Uint8Array = body;
					let recordedText = writtenText;
					if (imageFormat !== null) {
						const drawing = await drawViewerImage(
							parsed.doc,
							writtenText,
							imageFormat,
							path.dirname(resolvedFile),
						);
						// The file on display may have been switched while it was drawn
						if (relPath !== openPath) {
							return { kind: "not-open" };
						}
						if (drawing.kind === "failed") {
							return { kind: "draw-failed", message: drawing.message };
						}
						contents = drawing.image;
						recordedText = drawing.docText;
					}
					// The parent directory has already resolved inside the workspace, so it
					// is safe to create
					await mkdir(path.dirname(resolvedFile), { recursive: true });
					const settleDeadline = calcSettleDeadline();
					// Written out in full before the revision is looked at, so that only a
					// stat stands between the check and the rename
					let prepared = await prepareAtomicWrite(resolvedFile, contents);
					// What the file held before the write, from the look that let it land
					let beforeText: string | null = null;
					try {
						for (;;) {
							const isLastLook = Date.now() >= settleDeadline;
							const look = await lookAtFile(settleDeadline);
							if (look.kind !== "replaceable") {
								return look;
							}
							// Our lock does not hold back a writer outside this process, which
							// may have written the file since it was read. That write is kept,
							// and the file looked at again: it may hold what this write names
							// all the same (the same bytes written again, an editor saving
							// unchanged), and then there is nothing to refuse
							if (
								await prepared.commitIfUnchanged(
									look.snapshot?.identity ?? null,
								)
							) {
								beforeText = look.text;
								break;
							}
							if (isLastLook) {
								return { kind: "file-unsettled" };
							}
							await waitMs(SETTLE_RETRY_MS);
							prepared = await prepareAtomicWrite(resolvedFile, contents);
						}
					} finally {
						await prepared.abort();
					}
					// Recorded from what was written, read the way the watch reads it, so
					// the watch reads its own write back as something already known and
					// says nothing. Numbered after the rename, so a read that saw the file
					// before it and finishes later is not taken over this
					takeRead(beginRead());
					const revision = recordKnownText(recordedText);
					try {
						options.onViewerWrite?.({
							filePath: path.resolve(workspaceRoot, relPath),
							beforeText,
							writtenDoc: parsed.doc,
						});
					} catch (error) {
						// stdout carries the MCP protocol, so nothing but stderr can be written to
						console.error("failed to record a person's save:", error);
					}
					// Every window is told, the one that wrote included: it drops the echo
					// against the text it sent and takes the revision with it. The text
					// and the revision are the pair recorded, which for an image the
					// window's next write names
					broadcast({
						type: "docChanged",
						relPath,
						docText: recordedText,
						revision,
						viewOnly: isViewOnly,
					});
					return { kind: "written", revision };
				},
			);
		},
		syncOpenFile: async () => {
			const relPath = openPath;
			if (relPath === null) {
				return { kind: "none" };
			}
			const read = await refreshOpenFile(relPath);
			// What the windows were last sent is the answer rather than what this read
			// found: a newer read, or a person's write, may have been taken over it
			if (openPath === relPath && lastKnownRevision !== null) {
				return { kind: "synced", relPath, revision: lastKnownRevision };
			}
			if (read.kind === "unreadable") {
				return { kind: "unreadable", relPath, reason: read.reason };
			}
			return { kind: "none" };
		},
		calcOpenCanvasMessage: () => {
			if (
				openPath === null ||
				lastKnownText === null ||
				lastKnownRevision === null
			) {
				return null;
			}
			return {
				type: "openCanvas",
				relPath: openPath,
				docText: lastKnownText,
				revision: lastKnownRevision,
				viewOnly: isViewOnly,
			};
		},
		stopWatching,
	};
};
