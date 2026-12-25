// What every MCP session of one process shares: the canvas host, the locks the
// tools and a person's saves queue on, the barrier the screen tools wait behind,
// and the record of what changed in each file, which undo reads too. A server
// built per client session reads all of it from here, so two sessions never
// start a host each or keep separate records of one file. What is a session's
// own (where it last read the changes, which writes were its own and so which
// one undo takes back) is on the JiscribeMcpSession it opens.

import { randomUUID } from "node:crypto";
import { access } from "node:fs/promises";
import { basename, dirname, join } from "node:path";

import type { AiCanvasOpOutcome, AiDocOp } from "@jiscribe/ai-tools";
import { applyCanvasOp, createCanvasOpHistory } from "@jiscribe/ai-tools/apply";
import {
	isPageDocument,
	PAGE_PICTURE_REFUSAL,
	revertCanvasDocDiff,
	type CanvasDoc,
} from "@jiscribe/doc";

import { createCallBarrier } from "./callBarrier";
import {
	createCanvasChangeLog,
	MAX_CHANGE_LOG_FILES,
	type CanvasChangeLog,
	type CanvasChangeWriter,
	type CanvasUndoBlocker,
} from "./canvasChangeLog";
import { buildCanvasChangeReport } from "./canvasChangeReport";
import { canvasParser, canvasToolSet, docOps } from "./canvasDefinitions";
import { createCanvasFileLock, type CanvasFileLock } from "./canvasFileLock";
import {
	CanvasFileError,
	createEmptyCanvasDoc,
	embedCanvasImageSource,
	ensureCanvasFile,
	IntroducedDiagnosticsError,
	isCanvasImageName,
	loadCanvasFile,
	saveCanvasFile,
	serializeCanvasFile,
	writeCanvasImageFile,
	type CanvasImageFormat,
	type LoadedCanvasFile,
} from "./canvasStore";
import { assertCanvasImageExportTarget } from "./exportImageOutput";
import {
	describeDrawerUnavailable,
	FLUSH_EDITS_TIMEOUT_MS,
	isBrowserOpeningAllowed,
	startCanvasHost,
	type CanvasHost,
	type DrawDocImageOutcome,
} from "./host/canvasHost";
import type { HostActions, ViewerWrite } from "./host/canvasHostTypes";
import { openBrowser, type BrowserOpenOptions } from "./host/openBrowser";
import { PAGE_IMAGE_DISPLAY_REFUSAL } from "./host/pageImageDisplayRefusal";
import { createPathLock } from "./pathLock";

/**
 * The lock key of the one host the runtime holds: `open_canvas` and
 * `close_canvas` swap it, a document tool's draw starts one or puts its drawer
 * up, and the drawer's idle close folds them, so they are let through one at a
 * time. A NUL byte cannot appear in a file name, so this key can never queue
 * behind a real file.
 */
const HOST_LOCK_KEY = "\0canvas-host";

/**
 * The lock key that keeps `open_canvas` and `close_canvas` in the order they
 * arrived. Each holds it from start to finish, around the file lock it takes and
 * lets go of and the host lock it takes after: without it, one waiting on a file
 * lock would be overtaken by one arriving later. Nothing else takes it, so
 * nothing waits on it while holding another lock.
 */
const OPEN_ORDER_LOCK_KEY = "\0canvas-open-order";

/**
 * How long a host started in place of one that was serving another directory
 * waits for the window the closed host had to reconnect, before putting a window
 * of its own up. The viewer's reconnect backoff starts at a second and the token
 * it fetches before connecting adds a round trip, so this leaves room for a
 * couple of attempts; overshooting only delays a window nobody has yet, while
 * cutting it short leaves a person with two.
 */
const RECONNECT_GRACE_MS = 4_000;

/**
 * What open_canvas's reply ends with when a person's window shows the file
 * view-only. Led by a space, so the URL before it still reads as one word
 * (`/viewer: (\S+)/`). The selection caveat holds because a screen tool's
 * question goes to every window and the first answer wins: a view-only window
 * selects nothing, a headless one does
 */
const VIEW_ONLY_REPLY_NOTE =
	" (view-only: the user's window pans, zooms and opens links but edits nothing, and cannot return to editing itself; open_canvas without viewOnly makes it editable again. While it is view-only, select_objects and capture_canvas's selection region are unreliable)";

/**
 * How long the drawer is kept after its last draw. Launching one costs a
 * Chromium's cold start, so a run of edits on an image is drawn by one, and a
 * drawer nobody uses gives its browser back. The host it was started on goes
 * with it when that host has nothing else to do (see armDrawerIdleClose)
 */
export const DRAWER_IDLE_MS = 5 * 60 * 1_000;

/** How many of the things that stand in the way of an undo its refusal names */
export const MAX_REPORTED_UNDO_BLOCKERS = 20;

const describeUndoBlockerWriter = (by: CanvasUndoBlocker["by"]): string => {
	switch (by) {
		case "viewer":
			return "the user in the viewer";
		case "tool":
			return "another session's tool";
		case "outside":
			return "another editor or program";
	}
};

/**
 * One thing an undo was refused over. The ids and keys come from the file, so
 * they are written as JSON strings: one holding a line break cannot pass for a
 * line of the reply
 */
const describeUndoBlocker = (blocker: CanvasUndoBlocker): string => {
	switch (blocker.kind) {
		case "object":
			return JSON.stringify(blocker.id);
		case "order":
			return `the order of ${blocker.containerId === null ? "the top level" : JSON.stringify(blocker.containerId)}`;
		case "field":
			return `the document's ${JSON.stringify(blocker.key)}`;
	}
};

/** The undo tool's refusal when someone else's write since touched what the write to undo touched */
const formatUndoBlockedText = (blockers: CanvasUndoBlocker[]): string => {
	const lines = blockers
		.slice(0, MAX_REPORTED_UNDO_BLOCKERS)
		.map(
			(blocker) =>
				`- ${describeUndoBlocker(blocker)}, by ${describeUndoBlockerWriter(blocker.by)}`,
		);
	if (blockers.length > MAX_REPORTED_UNDO_BLOCKERS) {
		lines.push(`- and ${blockers.length - MAX_REPORTED_UNDO_BLOCKERS} more`);
	}
	return [
		"did not undo your last change, since someone else has changed what it touched since; nothing was changed. Changed since:",
		...lines,
		"Read what changed with get_changes and fix things forward instead.",
	].join("\n");
};

export type JiscribeMcpRuntimeOptions = {
	/**
	 * What puts a viewer window up; the default is openBrowser, which spawns a
	 * Chromium. It is what the host's `launchBrowser` receives, so it is called
	 * for a visible window with `{}` and for one nobody sees with mode
	 * `"headless"` and a URL carrying `?headless=1`. `JISCRIBE_MCP_NO_OPEN` still
	 * holds back the visible ones before this is reached
	 */
	launchViewer?: (url: string, browserOptions: BrowserOpenOptions) => void;
	/**
	 * Called by a non-headless openCanvas that finds a visible viewer already
	 * connected and launches nothing, so the owner can bring its window to the
	 * front. Never called for a headless open
	 */
	raiseVisibleViewer?: () => void;
	/**
	 * What the viewer's own menu may ask this process to do, a callback per
	 * action: the desktop app offers `openFile` (its file open dialog) and
	 * `quit`. Every host this runtime starts offers the same set, the one that
	 * replaces a host on a workspace switch included. Omitted, no host offers
	 * anything and the viewer draws no such menu. The viewer flushes no edits
	 * before asking; what a callback owes before it quits or switches files is
	 * on HostActions
	 */
	hostActions?: HostActions;
};

export type JiscribeMcpRuntime = {
	/**
	 * Does what the open_canvas tool does: creates the file if it is missing,
	 * starts or moves the host to the file's directory, shows the file, and puts
	 * a window up when none is there. It is no session's touch of the file: the
	 * tool calls JiscribeMcpSession's openCanvas, and this one is for an owner
	 * opening a file itself (the desktop app at startup and on Open…).
	 *
	 * An image carrying its diagram (.jis.png / .jis.svg) is shown as the
	 * document it carries, and a person's save of it is drawn afresh by the host's
	 * drawer, which is put up (not waited for) once the image is on display. A
	 * missing image is created as a .jis is, carrying an empty canvas drawn by the
	 * drawer; when it cannot be drawn nothing is created and the call fails. One
	 * carrying no valid document is refused, and so is one carrying a page document
	 * (PAGE_IMAGE_DISPLAY_REFUSAL).
	 *
	 * @param path The file as the AI gave it; it has to be absolute and name a
	 *   canvas file or an image carrying its diagram, or a CanvasFileError is
	 *   thrown, as it is for a file that exists but does not load, for an image
	 *   carrying a page document and for one that cannot be drawn to create it
	 * @param options `headless: true` puts up a window nobody sees, unless a
	 *   viewer of either kind is already connected. `viewOnly: true` (default
	 *   false) has the windows a person looks at show the file view-only, until
	 *   the next open of any file, which says it again
	 * @returns The tool's reply. A canvas that opened but got no headless window
	 *   comes back as text starting with `error:` rather than as a throw. A
	 *   view-only open that a person's window shows ends with a note saying so,
	 *   after the URL
	 */
	openCanvas: (
		path: string,
		options: { headless: boolean; viewOnly?: boolean },
	) => Promise<string>;
	/**
	 * Does what the close_canvas tool does: asks the windows to close and stops
	 * the host, unless a window refused to close. Taken in the order it arrived
	 * among openCanvas and closeCanvas calls.
	 *
	 * @returns The tool's reply; a window left open is reported as text starting
	 *   with `error:`, with the host left running
	 */
	closeCanvas: () => Promise<string>;
	/**
	 * Writes the document of the file on display, as saved (a person's edits not
	 * saved yet are not in it), to an image carrying it: what export_image does
	 * for a .jis.png / .jis.svg output. The file on display is read under its
	 * lock, which is let go of before the output's lock is taken; under that one
	 * the output is checked, drawn by the drawer (see drawCanvasImage) and
	 * written in one atomic write, replacing whatever is there without checking
	 * the document for findings. The output's change-log record then starts
	 * over: the write is no session's and no outside change, and no undo reaches
	 * back past it.
	 *
	 * @param outputPath Absolute, named as a canvas image. It has to sit in the
	 *   directory of the file on display, once resolved through its links, and
	 *   not be that file, nor the one on display when its lock is taken
	 * @returns What was written: the resolved path, its format and size, and the
	 *   placeholder sentence of the drawing (null when every image shape was drawn)
	 * @throws CanvasFileError when nothing is on display, the file on display
	 *   does not load, the output is refused, or it cannot be drawn or written;
	 *   nothing is written then
	 */
	exportCanvasAsImage: (outputPath: string) => Promise<CanvasImageExport>;
	/**
	 * Asks the viewers and the drawer to close and folds the host up, whether or
	 * not they did. With an image on display, the drawer is asked only once the
	 * viewers have gone, since a viewer's save on its way out needs it. Calling it
	 * again, or with no host running, does nothing. Takes no lock. The runtime
	 * stays usable: a later openCanvas starts a new host
	 */
	close: () => Promise<void>;
	/**
	 * Opens one MCP session's view of the runtime: the file tools through it are
	 * recorded as that session's writes, and get_changes reads from where that
	 * session last read. createJiscribeMcpServer opens one per server, so one per
	 * client connection
	 */
	openSession: () => JiscribeMcpSession;
	/**
	 * The host running now, or null before openCanvas and after it is folded up.
	 * A host started to draw an image for a document tool has nothing on display
	 * (getOpenPath null) until openCanvas
	 */
	getHost: () => CanvasHost | null;
	/**
	 * Waits out every file or host call that started before this one was made. A
	 * screen tool calls it before its first await, so "before" is the order the
	 * calls were handed over in
	 */
	waitForEarlierCalls: () => Promise<void>;
};

/**
 * What one MCP session (one client connection) reaches the files through. Every
 * call is tracked by the runtime's callBarrier, so a screen tool waits for it.
 *
 * The first time the session touches a file through any of these, the file is
 * read and its change-log position taken as where the session's reading of
 * changes starts; a file that cannot be read then is tried again next time.
 */
export type JiscribeMcpSession = {
	/**
	 * Does what JiscribeMcpRuntime's openCanvas does, and counts as touching the
	 * file, so changes a person makes in the viewer from then on are the
	 * session's to read.
	 *
	 * @param path The file as the AI gave it, as JiscribeMcpRuntime's openCanvas
	 *   takes it
	 * @param options As JiscribeMcpRuntime's openCanvas takes them: `headless`,
	 *   and `viewOnly` (default false)
	 * @returns The tool's reply, as JiscribeMcpRuntime's openCanvas gives it
	 */
	openCanvas: (
		path: string,
		options: { headless: boolean; viewOnly?: boolean },
	) => Promise<string>;
	/**
	 * Applies one document operation to one file under its lock, writing it back
	 * only when the operation changed the document, recorded in the change log as
	 * this session's write. `undo` takes back the session's newest write in the
	 * change log not undone yet, refused when someone else has touched since what
	 * it touched.
	 *
	 * An image carrying its diagram (.jis.png / .jis.svg) is edited through the
	 * document embedded in it, and a write replaces the image with a fresh
	 * drawing of the result carrying it. The drawing is the drawer's (see
	 * drawCanvasImage), launched when none is connected; when nothing can draw,
	 * the call fails and the image is left as it was.
	 *
	 * @param path The file as the AI gave it, resolved by toCanvasDocPath
	 * @param op The operation; a read-only one leaves the file untouched and is
	 *   no step of undo. `listTypes` does not read the file at all, so it
	 *   answers for a missing or unparseable one and does not count as touching it
	 * @returns The op's outcome. When image shapes were drawn into an image as
	 *   placeholders, the sentence saying so is appended to `text` and given
	 *   alone as `placeholderNote`, for a tool that replies in words of its own
	 */
	applyDocOpToFile: (path: string, op: AiDocOp) => Promise<DocOpFileOutcome>;
	/**
	 * The gate every other tool naming a canvas file or an image goes through
	 * (see CanvasFileLock)
	 */
	withCanvasFileLock: CanvasFileLock;
	/**
	 * What get_changes answers: the writes to one file from a position on, oldest
	 * first, as JSON text (see buildCanvasChangeReport).
	 *
	 * @param path The file as the AI gave it, resolved by toCanvasDocPath. It is
	 *   read first, so a change made outside since the last look is the newest
	 *   entry; a file that cannot be read throws as the other file tools do
	 * @param since A position a reply gave earlier. Omitted, the session's own:
	 *   where its last call without `since` got to, else where it first touched
	 *   the file. Only a call without it moves the session's position on
	 */
	readChanges: (path: string, since: string | undefined) => Promise<string>;
};

/** What exportCanvasAsImage wrote */
export type CanvasImageExport = {
	/** The image written, resolved through its links */
	writtenPath: string;
	/** The image's format, read off its name */
	format: CanvasImageFormat;
	/** The size of the file written, in bytes */
	byteCount: number;
	/**
	 * The sentence saying how many image shapes were drawn as placeholders; null
	 * when every one was drawn
	 */
	placeholderNote: string | null;
};

/** What applyDocOpToFile answers: the op's outcome, with what a drawing added */
export type DocOpFileOutcome = AiCanvasOpOutcome & {
	/**
	 * The sentence saying how many image shapes were drawn into the written image
	 * as placeholders, also appended to `text`; absent when the op wrote no image
	 * or every image shape was drawn
	 */
	placeholderNote?: string;
};

/** What the runtime's file calls need of the session they are made for */
type SessionState = {
	/** Recorded on the session's tool writes, to tell them from other sessions' */
	sessionId: string;
	/**
	 * Takes the file's change-log position now as where the session's reading of
	 * it starts, unless the session has a position for it already. Called under
	 * the file's lock, right after the file was observed
	 */
	startReadingAtCurrent: (filePath: string) => void;
};

/**
 * Create the state the tools of every MCP server in this process share.
 *
 * @param options How viewer windows are put up and brought forward, and what
 *   the viewer may ask this process to do. Omitted, windows are spawned browsers,
 *   nothing is raised and no action is offered
 * @returns A runtime with no host running; the first openCanvas starts one
 */
export function createJiscribeMcpRuntime(
	options: JiscribeMcpRuntimeOptions = {},
): JiscribeMcpRuntime {
	const launchViewer = options.launchViewer ?? openBrowser;

	// The viewer is started only when openCanvas is first called, and reused after
	// that. Its lifetime follows the windows: once the last one closes and none
	// comes back within the grace period it is folded up and the port given back
	let host: CanvasHost | null = null;

	// Let operations on the same file through one at a time. Being cut in on
	// between load → modify → write back makes the later write-back discard the
	// earlier change along with it
	const withPathLock = createPathLock();
	// What a screen tool waits out before it asks the viewer: every call that can
	// write a file, or switch or fold up the host, which had arrived ahead of it.
	// The file calls that only read are tracked along with the rest, since the
	// gate they share cannot tell the two apart
	const callBarrier = createCallBarrier();
	const withCanvasFileLockUntracked = createCanvasFileLock(withPathLock);
	// Every tool naming a canvas file goes through this, so the calls on one file
	// run in the order they arrived even though resolving the path is asynchronous
	const withCanvasFileLock: CanvasFileLock = (path, task) =>
		callBarrier.track(() => withCanvasFileLockUntracked(path, task));
	// Every observation in it is made under the file's lock, so a write's
	// "before" is the "after" of the write ahead of it
	const changeLog: CanvasChangeLog = createCanvasChangeLog();

	/**
	 * Records a person's save, under the lock the save holds. Synchronous and
	 * without I/O: it runs inside that lock, and taking the lock again would wait
	 * on itself
	 */
	const observeViewerWrite = ({
		filePath,
		beforeText,
		writtenDoc,
	}: ViewerWrite): void => {
		const before = beforeText === null ? null : canvasParser.parse(beforeText);
		if (before?.kind === "ok") {
			changeLog.observe(filePath, before.doc, { kind: "outside" });
		} else {
			changeLog.reset(filePath);
		}
		changeLog.observe(filePath, writtenDoc, { kind: "viewer" });
	};

	/**
	 * The drawer's idle close, armed for one host: the time it is due at, and the
	 * timer. Re-armed by every draw; null when none is armed
	 */
	let drawerIdleClose: {
		armedHost: CanvasHost;
		dueAtMs: number;
		timer: ReturnType<typeof setTimeout>;
	} | null = null;
	/**
	 * How many draws are in the air: a document tool's, counted from the moment
	 * it has its drawer until drawDocImage settles; a person's save of an image,
	 * from before its drawer is opened (see startHost's onViewerSaveDraw); and the
	 * drawer being put up for an image on display (warmDrawer). The idle close
	 * leaves the drawer alone while any is, so it never closes one an open is
	 * still bringing up
	 */
	let drawsInFlightCount = 0;

	const cancelDrawerIdleClose = (): void => {
		if (drawerIdleClose !== null) {
			clearTimeout(drawerIdleClose.timer);
			drawerIdleClose = null;
		}
	};

	/**
	 * (Re-)arms the drawer's idle close for a host, DRAWER_IDLE_MS from now. Called
	 * under the host lock. When it fires it takes the host lock and closes the
	 * drawer only if an arm is still set for the host running, no draw is in the
	 * air and that arm's time has really run out: a draw that took the lock first
	 * re-armed it, and a fired callback queued behind that draw must not close the
	 * drawer under it. Nor is it closed while the host has an image on display,
	 * whose next save by a person needs it: the arm is set again instead. The
	 * host goes too when it has no viewer and nothing on display, which is a host
	 * only drawing started
	 */
	const armDrawerIdleClose = (armedHost: CanvasHost): void => {
		cancelDrawerIdleClose();
		const dueAtMs = Date.now() + DRAWER_IDLE_MS;
		const timer = setTimeout(() => {
			// Not through the callBarrier: closing an idle drawer is nothing a screen
			// tool has to wait behind
			withPathLock(HOST_LOCK_KEY, async () => {
				// Read off the arm as it is now, not as it was when this timer was set
				const currentArm = drawerIdleClose;
				if (
					currentArm === null ||
					host !== currentArm.armedHost ||
					Date.now() < currentArm.dueAtMs
				) {
					return;
				}
				const idleHost = currentArm.armedHost;
				const displayedPath = idleHost.getOpenPath();
				if (
					drawsInFlightCount > 0 ||
					(displayedPath !== null && isCanvasImageName(displayedPath))
				) {
					armDrawerIdleClose(idleHost);
					return;
				}
				drawerIdleClose = null;
				await idleHost.closeDrawer();
				if (
					!idleHost.hasVisibleViewer() &&
					!idleHost.hasHeadlessViewer() &&
					idleHost.getOpenPath() === null
				) {
					host = null;
					await idleHost.close();
				}
			}).catch((error: unknown) => {
				console.error("failed to close the idle drawer:", error);
			});
		}, DRAWER_IDLE_MS);
		timer.unref();
		drawerIdleClose = { armedHost, dueAtMs, timer };
	};

	/**
	 * Puts the drawer up for an image just put on display, without waiting for it,
	 * so a person's save does not spend the flush's or a closing window's time on
	 * a cold browser. Counted as a draw in the air until the open settles, and
	 * arms the idle close, which a switch to a canvas file then leaves to close
	 * it. Called under the host lock; a failure is written to stderr alone, a save
	 * opening the drawer again for itself.
	 */
	const warmDrawer = (warmedHost: CanvasHost): void => {
		armDrawerIdleClose(warmedHost);
		drawsInFlightCount += 1;
		void Promise.resolve()
			.then(() => warmedHost.openDrawer())
			.then(
				(outcome) => {
					// A host folded up meanwhile has nothing to report
					if (!outcome.ok && host === warmedHost) {
						// stdout carries the MCP protocol, so nothing but stderr can be
						// written to
						console.error(
							`could not put the drawer up for the image on display: ${outcome.reason}`,
						);
					}
				},
				(error: unknown) => {
					console.error(
						"could not put the drawer up for the image on display:",
						error,
					);
				},
			)
			.finally(() => {
				drawsInFlightCount -= 1;
				if (host === warmedHost) {
					armDrawerIdleClose(warmedHost);
				}
			});
	};

	/**
	 * Start the host, arranging for it to be folded up once every window is closed.
	 *
	 * @param workspaceRoot The base directory of the file API (absolute path)
	 * @param shouldOpenBrowser false when the caller opens a headless window
	 *   itself. undefined leaves it to `JISCRIBE_MCP_NO_OPEN`, which is how a plain
	 *   open has always decided
	 * @returns The started host. It has nothing to show yet, so call openFile next
	 */
	const startHost = async (
		workspaceRoot: string,
		shouldOpenBrowser: boolean | undefined,
	): Promise<CanvasHost> => {
		const started: CanvasHost = await startCanvasHost({
			workspaceRoot,
			...(shouldOpenBrowser === undefined ? {} : { shouldOpenBrowser }),
			// A person's save goes through the gate the tools go through, so it never
			// lands in the middle of a tool's load → modify → write back
			withFileLock: withPathLock,
			launchBrowser: launchViewer,
			hostActions: options.hostActions,
			onViewerWrite: observeViewerWrite,
			// The idle close has to know of a person's save being drawn, or it could
			// close the drawer under it. Only the host running now is armed: a save
			// that settles on a host replaced since must not cancel the arm of the
			// one that replaced it
			onViewerSaveDraw: () => {
				drawsInFlightCount += 1;
				return () => {
					drawsInFlightCount -= 1;
					if (host === started) {
						armDrawerIdleClose(started);
					}
				};
			},
			onViewerEditsDropped: ({ filePath, dropped }) => {
				// Taken under the file's lock, after whatever is writing it now
				withPathLock(filePath, async () => {
					changeLog.recordDroppedEdits(filePath, dropped);
				}).catch((error: unknown) => {
					console.error("failed to record the edits a merge dropped:", error);
				});
			},
			onViewersGone: () => {
				void (async () => {
					// If another host has already taken over, this one is done with and
					// has been folded up
					if (host !== started) {
						return;
					}
					host = null;
					await started.close();
				})();
			},
		});
		return started;
	};

	/**
	 * Let the calls that own the host through one at a time. `host ??= await
	 * startHost(...)` reads the variable before the await and assigns after it, so
	 * two calls arriving together would each start a host and one would be left
	 * running with nothing pointing at it.
	 */
	const withHostLockUntracked = <T>(task: () => Promise<T>): Promise<T> =>
		withPathLock(HOST_LOCK_KEY, task);
	const withHostLock = <T>(task: () => Promise<T>): Promise<T> =>
		callBarrier.track(() => withHostLockUntracked(task));

	/**
	 * Runs an openCanvas or closeCanvas in arrival order (OPEN_ORDER_LOCK_KEY),
	 * tracked by the callBarrier as one call from the moment it arrives, so a
	 * screen tool sent after it waits for all of it, the gaps between its locks
	 * included. The locks inside are taken untracked.
	 */
	const withOpenOrder = <T>(task: () => Promise<T>): Promise<T> =>
		callBarrier.track(() => withPathLock(OPEN_ORDER_LOCK_KEY, task));

	/**
	 * Draws a document as the image a document tool writes it back as, with the
	 * document embedded: what saveCanvasFile is handed as drawImage for an image.
	 *
	 * First, under the host lock, a host and a connected drawer are made sure of,
	 * without touching the file on display: a running host is used as it is
	 * (whatever its directory, file and windows), and with none one is started on
	 * the image's directory with nothing on display and no window put up. A
	 * drawer is launched when none is connected, and its failure is the error; a
	 * host started by this call is then folded up again before the lock is let
	 * go. The draw itself runs outside the host lock, so draws of different
	 * images run side by side; the host closing meanwhile fails it.
	 *
	 * This runs inside the image's file lock and takes the host lock: file lock →
	 * host lock. Nothing takes them the other way round: openCanvas lets go of the
	 * file lock before it takes the host lock (see openCanvas), and creating an
	 * image, the one draw openCanvas makes, is this same order.
	 *
	 * @param imagePath The image as toCanvasDocPath resolved it, through its
	 *   links; image `src`s are read relative to its directory
	 * @param doc The document to draw and embed, as it is to be written
	 * @param format The image's format
	 * @returns The image to write, carrying `doc` exactly, and the placeholder
	 *   sentence, null when every image shape was drawn
	 * @throws CanvasFileError when no drawer could be had or it could not draw, and
	 *   for a page document before either is tried
	 */
	const drawCanvasImage = async (
		imagePath: string,
		doc: CanvasDoc,
		format: CanvasImageFormat,
	): Promise<{ image: Uint8Array; placeholderNote: string | null }> => {
		if (isPageDocument(doc)) {
			throw new CanvasFileError(PAGE_PICTURE_REFUSAL);
		}
		const drawingHost = await withHostLock(async () => {
			let startedHost: CanvasHost | null = null;
			if (host === null) {
				startedHost = await startHost(dirname(imagePath), false);
				host = startedHost;
			}
			const currentHost = host;
			const drawer = await currentHost.openDrawer();
			if (!drawer.ok) {
				// It has no window and nothing on display, and would hold the port
				// until the process exits
				if (startedHost !== null && host === startedHost) {
					host = null;
					await startedHost.close();
				}
				throw new CanvasFileError(describeDrawerUnavailable(drawer.reason));
			}
			armDrawerIdleClose(currentHost);
			drawsInFlightCount += 1;
			return currentHost;
		});
		let drawn: DrawDocImageOutcome;
		try {
			drawn = await drawingHost.drawDocImage({
				doc,
				docDirPath: dirname(imagePath),
				format,
			});
		} finally {
			drawsInFlightCount -= 1;
		}
		if (!drawn.ok) {
			throw new CanvasFileError(drawn.reason);
		}
		return {
			// The page embedded the document it drew, which carries the background
			// painted for the drawing; the image has to reopen as the one it was
			// made from
			image: embedCanvasImageSource(drawn.image, format, doc),
			placeholderNote: drawn.placeholderNote,
		};
	};

	/**
	 * Writes a tool's edit back (see saveCanvasFile in ./canvasStore), drawing an
	 * image afresh when the file is one.
	 *
	 * @param isUndo Whether the edit is an undo, which puts back only values the
	 *   file held before and so skips the bound on coordinates: checked, the undo
	 *   of a fix to a shape past it would be refused, and stay to block every
	 *   undo before it
	 * @returns The placeholder sentence of the drawing, or null when nothing was
	 *   drawn as a placeholder or the file is no image
	 */
	const saveToolWrite = async (
		filePath: string,
		doc: CanvasDoc,
		loaded: LoadedCanvasFile,
		isUndo: boolean,
	): Promise<string | null> => {
		const origin = { loaded, skipsGeometryMaxCheck: isUndo };
		if (!isCanvasImageName(filePath)) {
			await saveCanvasFile(filePath, doc, origin);
			return null;
		}
		let placeholderNote: string | null = null;
		await saveCanvasFile(filePath, doc, origin, async (docToDraw, format) => {
			const drawn = await drawCanvasImage(filePath, docToDraw, format);
			placeholderNote = drawn.placeholderNote;
			return drawn.image;
		});
		return placeholderNote;
	};

	/** Appends the placeholder sentence of a write, when there is one, to an outcome */
	const withPlaceholderNote = (
		outcome: AiCanvasOpOutcome,
		placeholderNote: string | null,
	): DocOpFileOutcome =>
		placeholderNote === null
			? outcome
			: {
					...outcome,
					text: `${outcome.text}\n${placeholderNote}`,
					placeholderNote,
				};

	/**
	 * Records a tool's write as the file will read it back: the text written,
	 * parsed again, rather than the document handed to the save, which the
	 * parser trims (unknown properties, empty groups) and which would otherwise
	 * show up as an outside change on the next read. A text that does not parse
	 * leaves no "before" for the next write, so the record starts over.
	 *
	 * @param writtenDoc The document saveCanvasFile was given and wrote
	 */
	const observeToolWrite = (
		filePath: string,
		writtenDoc: CanvasDoc,
		writer: CanvasChangeWriter,
	): void => {
		const written = canvasParser.parse(serializeCanvasFile(writtenDoc));
		if (written.kind === "ok") {
			changeLog.observe(filePath, written.doc, writer);
		} else {
			changeLog.reset(filePath);
		}
	};

	/**
	 * Applies one document operation to one file under its lock (see
	 * JiscribeMcpSession's applyDocOpToFile).
	 *
	 * @param session The session it is applied for, whose write it is recorded as
	 */
	const applyDocOpToFile = async (
		path: string,
		op: AiDocOp,
		session: SessionState,
	): Promise<DocOpFileOutcome> => {
		return await withCanvasFileLock(path, async (filePath) => {
			if (op.kind === "listTypes") {
				// It answers from the shape set, not the drawing, so a file open_canvas
				// has not created yet answers the same as an empty one
				const emptyDoc = createEmptyCanvasDoc();
				return applyCanvasOp(
					op,
					{ getDoc: () => emptyDoc, replaceDoc: () => {} },
					createCanvasOpHistory(),
					docOps,
					canvasToolSet,
				);
			}
			const loaded = await loadCanvasFile(filePath);
			const loadedDoc = loaded.doc;
			// What changed since the last write we saw is someone else's, and the
			// session's reading starts here if it has not touched the file before
			changeLog.observe(filePath, loadedDoc, { kind: "outside" });
			session.startReadingAtCurrent(filePath);
			if (op.kind === "undo") {
				return await undoOwnWrite(filePath, loaded, session);
			}
			let nextDoc: CanvasDoc | null = null;
			// The steps undo takes back are the change log's entries, so the history
			// applyCanvasOp keeps is thrown away with the call
			const outcome = applyCanvasOp(
				op,
				{
					getDoc: () => nextDoc ?? loadedDoc,
					replaceDoc: (replacement) => {
						nextDoc = replacement;
					},
				},
				createCanvasOpHistory(),
				docOps,
				canvasToolSet,
			);
			if (nextDoc === null) {
				return outcome;
			}
			const placeholderNote = await saveToolWrite(
				filePath,
				nextDoc,
				loaded,
				false,
			);
			observeToolWrite(filePath, nextDoc, {
				kind: "tool",
				sessionId: session.sessionId,
				isUndo: false,
			});
			return withPlaceholderNote(outcome, placeholderNote);
		});
	};

	/**
	 * Takes the session's newest write not undone yet back off the file as it is
	 * now, under the file's lock, after the load has been observed. Nothing is
	 * written, and the write is left to be tried again, when it is refused.
	 *
	 * @param loaded The file as just loaded and observed
	 */
	const undoOwnWrite = async (
		filePath: string,
		loaded: LoadedCanvasFile,
		session: SessionState,
	): Promise<DocOpFileOutcome> => {
		const plan = changeLog.planUndo(filePath, session.sessionId);
		if (plan.kind === "none") {
			return { ok: false, text: "nothing of yours left to undo" };
		}
		if (plan.kind === "blocked") {
			return { ok: false, text: formatUndoBlockedText(plan.blockers) };
		}
		let revertedDoc: CanvasDoc;
		try {
			revertedDoc = revertCanvasDocDiff(loaded.doc, plan.diff);
		} catch (error) {
			const reason = error instanceof Error ? error.message : String(error);
			return {
				ok: false,
				text: `did not undo your last change, since the record of it and the file now disagree; nothing was changed: ${reason}`,
			};
		}
		let placeholderNote: string | null;
		try {
			placeholderNote = await saveToolWrite(
				filePath,
				revertedDoc,
				loaded,
				true,
			);
		} catch (error) {
			if (error instanceof IntroducedDiagnosticsError) {
				return {
					ok: false,
					text: `did not undo your last change, since undoing it would add to what diagnose_canvas reports for the file; nothing was changed. ${error.message}`,
				};
			}
			throw error;
		}
		observeToolWrite(filePath, revertedDoc, {
			kind: "tool",
			sessionId: session.sessionId,
			isUndo: true,
		});
		changeLog.markUndone(filePath, plan.seq);
		return withPlaceholderNote(
			{ ok: true, text: "undid your last change" },
			placeholderNote,
		);
	};

	/**
	 * openCanvas's part for an image, under its file lock: a missing one is
	 * created carrying an empty canvas, as ensureCanvasFile creates a .jis, and an
	 * existing one is loaded, refused when it carries no valid document or a page
	 * document. The empty canvas is drawn by drawCanvasImage, so the host lock is
	 * taken inside this file lock, in the order a document tool's draw takes them.
	 *
	 * @param imagePath The image as toCanvasDocPath resolved it
	 * @returns true when it was created; false when it was there, one put there
	 *   while the empty canvas was drawn included
	 * @throws CanvasFileError when the existing image does not load or carries a
	 *   page document, or a missing one cannot be drawn or written, which leaves
	 *   nothing at the path
	 */
	const ensureCanvasImageFile = async (imagePath: string): Promise<boolean> => {
		const isImagePresent = (): Promise<boolean> =>
			access(imagePath).then(
				() => true,
				() => false,
			);
		if (!(await isImagePresent())) {
			try {
				await saveCanvasFile(
					imagePath,
					createEmptyCanvasDoc(),
					{ isNewFile: true },
					async (docToDraw, format) =>
						(await drawCanvasImage(imagePath, docToDraw, format)).image,
				);
				return true;
			} catch (error) {
				// A file put there by something else meanwhile, which the write
				// refused to replace, is opened as one found there
				if (!(await isImagePresent())) {
					throw error;
				}
			}
		}
		const { doc } = await loadCanvasFile(imagePath);
		if (isPageDocument(doc)) {
			throw new CanvasFileError(PAGE_IMAGE_DISPLAY_REFUSAL);
		}
		return false;
	};

	/**
	 * Does what the open_canvas tool does (see JiscribeMcpRuntime's openCanvas).
	 *
	 * Lock order: the open order lock for the whole call; inside it the file's
	 * lock, let go of before the host lock is taken. Drawing an image for a
	 * document tool takes its file lock and then the host lock, so holding the
	 * host lock while waiting on a file lock would make a cycle of the two. The
	 * one exception is creating a missing image, which draws it under the file
	 * lock and so takes the host lock inside it, in that same order.
	 *
	 * @param onFileLocked Run under the file's lock once the file is known to
	 *   open, before the lock is let go; a session marks the file touched here. It
	 *   must not take that lock itself, which it is already inside
	 */
	const openCanvas = (
		path: string,
		{ headless, viewOnly = false }: { headless: boolean; viewOnly?: boolean },
		onFileLocked?: (filePath: string) => Promise<void>,
	): Promise<string> =>
		withOpenOrder(async () => {
			const { filePath, isCreated } = await withCanvasFileLockUntracked(
				path,
				async (resolvedPath) => {
					const isFileCreated = isCanvasImageName(resolvedPath)
						? await ensureCanvasImageFile(resolvedPath)
						: await ensureCanvasFile(resolvedPath);
					await onFileLocked?.(resolvedPath);
					return { filePath: resolvedPath, isCreated: isFileCreated };
				},
			);
			return await withHostLockUntracked(() =>
				showCanvas(filePath, isCreated, headless, viewOnly),
			);
		});

	/**
	 * openCanvas's part under the host lock: moves or starts the host, shows the
	 * file, and puts a window up as asked.
	 *
	 * @param filePath The file as toCanvasDocPath resolved it, known to open
	 * @param isCreated Whether openCanvas has just created it
	 */
	const showCanvas = async (
		filePath: string,
		isCreated: boolean,
		headless: boolean,
		viewOnly: boolean,
	): Promise<string> => {
		// filePath is resolved through its links, so the key a person's save
		// locks on (this root joined with the file name) is the tools' key
		const workspaceRoot = dirname(filePath);

		// The file API cannot get outside the workspace, so being pointed at
		// another directory restarts the host on that directory (the viewer
		// reconnects on its own)
		let hadVisibleViewer = false;
		if (host !== null && host.workspaceRoot !== workspaceRoot) {
			// The window the old host had comes back to the port on its own,
			// so the host replacing it must not open one of its own before it
			// is clear that window is not returning
			hadVisibleViewer = host.hasVisibleViewer();
			// A save the window is still holding has nowhere to go once this
			// host is gone, so it is asked for before the teardown
			await host.flushViewers(FLUSH_EDITS_TIMEOUT_MS);
			await host.close();
			host = null;
		}
		// The environment variable that says not to open a window means "do
		// not put one up unasked", so an explicit headless request goes ahead
		const isReusedHost = host !== null;
		host ??= await startHost(
			workspaceRoot,
			headless || hadVisibleViewer ? false : undefined,
		);
		await host.openFile(basename(filePath), { viewOnly });
		if (isCanvasImageName(filePath)) {
			warmDrawer(host);
		}

		const state = isCreated ? "created and opened" : "opened";
		// The window the closed host had is given time to come back before
		// anything is opened in its place, visible or not. With no window
		// allowed on screen there is nothing to open instead, so nothing to
		// wait for
		const didWindowReturn =
			hadVisibleViewer && (headless || isBrowserOpeningAllowed())
				? await host.waitForViewer(RECONNECT_GRACE_MS)
				: false;
		if (!headless) {
			// A host kept alive by a headless window has nothing on screen, so
			// a plain open has to put a window up even though the host is
			// already running. A host started just above opened its own,
			// except where it was waiting for the window the closed host had
			if (hadVisibleViewer || isReusedHost) {
				if (host.hasVisibleViewer()) {
					options.raiseVisibleViewer?.();
				} else if (!hadVisibleViewer || !didWindowReturn) {
					host.openVisibleViewer();
				}
			}
			// Decided without hasVisibleViewer: the window just put up may not
			// have connected yet, and it is the one that shows the file view-only
			return `${state} ${basename(filePath)} — viewer: ${host.url}${viewOnly ? VIEW_ONLY_REPLY_NOTE : ""}`;
		}
		const outcome = await host.openHeadlessViewer();
		if (!outcome.ok) {
			return `error: ${state} ${basename(filePath)}, but no headless viewer could be opened, so the tools that need a canvas on screen have nothing to work with: ${outcome.reason}`;
		}
		const openedIn = outcome.didOpenWindow
			? "a headless viewer (nothing is on the user's screen)"
			: "the viewer window already open";
		// A headless open is view-only for a person only through a window of
		// theirs already connected, which is the one it was shown in
		const viewOnlyNote =
			viewOnly && host.hasVisibleViewer() ? VIEW_ONLY_REPLY_NOTE : "";
		return `${state} ${basename(filePath)} in ${openedIn} — viewer: ${host.url}${viewOnlyNote}`;
	};

	/** Does what export_image does for an image output (see JiscribeMcpRuntime's) */
	const exportCanvasAsImage = async (
		outputPath: string,
	): Promise<CanvasImageExport> => {
		// Decided once, before the first await: what is compared with the output
		// below is this file, wherever the host goes meanwhile
		const displayingHost = host;
		const displayedRelPath = displayingHost?.getOpenPath() ?? null;
		if (displayingHost === null || displayedRelPath === null) {
			throw new CanvasFileError(
				"no canvas is on display, so there is nothing to export",
			);
		}
		const sourcePath = join(displayingHost.workspaceRoot, displayedRelPath);
		const sourceDoc = await withCanvasFileLock(
			sourcePath,
			async (filePath) => (await loadCanvasFile(filePath)).doc,
		);
		return await withCanvasFileLock(outputPath, async (targetPath) => {
			await assertCanvasImageExportTarget(sourcePath, targetPath, outputPath);
			const displayedNowRelPath = host?.getOpenPath() ?? null;
			const displayedNowPath =
				host === null || displayedNowRelPath === null
					? null
					: join(host.workspaceRoot, displayedNowRelPath);
			if (targetPath === sourcePath || targetPath === displayedNowPath) {
				throw new CanvasFileError(
					`${outputPath} is the file on display, which export_image does not write over; name another .jis.png / .jis.svg`,
				);
			}
			// Set by the draw; typed wide so the check after the write is not
			// narrowed away
			let written = null as Omit<CanvasImageExport, "writtenPath"> | null;
			await writeCanvasImageFile(
				targetPath,
				sourceDoc,
				async (docToDraw, format) => {
					const drawn = await drawCanvasImage(targetPath, docToDraw, format);
					written = {
						format,
						byteCount: drawn.image.length,
						placeholderNote: drawn.placeholderNote,
					};
					return drawn.image;
				},
			);
			if (written === null) {
				throw new Error(`${targetPath} was written without being drawn`);
			}
			// The export is no edit: what the record held of the file is not
			// carried past a write that replaced it whole
			changeLog.reset(targetPath);
			return { writtenPath: targetPath, ...written };
		});
	};

	const closeCanvas = (): Promise<string> =>
		withOpenOrder(() =>
			withHostLockUntracked(async () => {
				if (host === null) {
					return "no canvas viewer is open";
				}
				const { closedCount, remainingCount } = await host.closeViewers();
				if (remainingCount > 0) {
					// Stopping the server while a window remains leaves that window
					// looking for somewhere to reconnect. It would join whichever host
					// takes this port next, so it is not stopped
					const advice = host.hasHeadlessViewer()
						? "a headless viewer cannot be closed by hand, so the port is held until this MCP session ends, which folds the server and lets that window close itself"
						: "close the window(s) by hand";
					return `error: ${remainingCount} viewer window(s) refused to close, so the local server is left running; ${advice}`;
				}
				await host.close();
				host = null;
				return closedCount === 0
					? "no viewer window was open; stopped the local server"
					: `closed ${closedCount} viewer window(s) and stopped the local server`;
			}),
		);

	const close = async (): Promise<void> => {
		cancelDrawerIdleClose();
		const started = host;
		if (started === null) {
			return;
		}
		host = null;
		// Ask the windows to close before the connections are cut. A headless one
		// has no person to close it, and a window told nothing would only spend
		// its time looking for a host to reconnect to. The drawer is asked
		// alongside, so its wait adds nothing to the time a shutdown takes,
		// except while an image is on display: a viewer writes its edits out on
		// its way, and that save is drawn by the drawer
		const displayedPath = started.getOpenPath();
		if (displayedPath !== null && isCanvasImageName(displayedPath)) {
			await started.closeViewers();
			await started.closeDrawer();
		} else {
			await Promise.all([started.closeViewers(), started.closeDrawer()]);
		}
		await started.close();
	};

	const openSession = (): JiscribeMcpSession => {
		const sessionId = randomUUID();
		// Where this session's reading of each file's changes has got to, as a
		// change-log position. Re-inserted on every use, so the Map's own order is
		// least recently used first
		const readPositionByPath = new Map<string, string>();
		const rememberReadPosition = (filePath: string, position: string): void => {
			readPositionByPath.delete(filePath);
			readPositionByPath.set(filePath, position);
			if (readPositionByPath.size > MAX_CHANGE_LOG_FILES) {
				const oldestPath = readPositionByPath.keys().next().value;
				if (oldestPath !== undefined) {
					readPositionByPath.delete(oldestPath);
				}
			}
		};
		const session: SessionState = {
			sessionId,
			startReadingAtCurrent: (filePath) => {
				if (readPositionByPath.has(filePath)) {
					return;
				}
				const position = changeLog.getPosition(filePath);
				if (position !== null) {
					rememberReadPosition(filePath, position);
				}
			},
		};

		/**
		 * Marks a file touched for a session that has not touched it yet: reads it,
		 * records what changed outside, and starts the session's reading there. A
		 * file that cannot be read is left for the next touch, without an error.
		 * Run under the file's lock, before the task that touches it
		 */
		const touchFile = async (filePath: string): Promise<void> => {
			if (readPositionByPath.has(filePath)) {
				return;
			}
			let loadedDoc: CanvasDoc;
			try {
				loadedDoc = (await loadCanvasFile(filePath)).doc;
			} catch {
				return;
			}
			changeLog.observe(filePath, loadedDoc, { kind: "outside" });
			session.startReadingAtCurrent(filePath);
		};

		const readChanges = (
			path: string,
			since: string | undefined,
		): Promise<string> =>
			withCanvasFileLock(path, async (filePath) => {
				const loaded = await loadCanvasFile(filePath);
				changeLog.observe(filePath, loaded.doc, { kind: "outside" });
				session.startReadingAtCurrent(filePath);
				// The file was just observed, so it has a record and the session a
				// position in it
				const currentPosition = changeLog.getPosition(filePath);
				const sessionPosition = readPositionByPath.get(filePath);
				if (currentPosition === null || sessionPosition === undefined) {
					throw new Error(`no change record is held for ${filePath}`);
				}
				const read = changeLog.readSince(filePath, since ?? sessionPosition);
				const report = buildCanvasChangeReport(read, {
					sessionId,
					currentPosition,
				});
				// A call naming its own start reads a range again, or a broken one;
				// either way it leaves the session's place alone
				if (since === undefined) {
					rememberReadPosition(filePath, report.position);
				}
				return report.text;
			});

		return {
			openCanvas: (path, options) => openCanvas(path, options, touchFile),
			applyDocOpToFile: (path, op) => applyDocOpToFile(path, op, session),
			withCanvasFileLock: (path, task) =>
				withCanvasFileLock(path, async (filePath) => {
					await touchFile(filePath);
					return await task(filePath);
				}),
			readChanges,
		};
	};

	return {
		openCanvas: (path, options) => openCanvas(path, options),
		closeCanvas,
		exportCanvasAsImage,
		close,
		openSession,
		getHost: () => host,
		waitForEarlierCalls: callBarrier.waitForTrackedCalls,
	};
}
