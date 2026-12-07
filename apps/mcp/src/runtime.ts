// What every MCP session of one process shares: the canvas host, the locks the
// tools and a person's saves queue on, the barrier the screen tools wait behind,
// the undo history and the record of what changed in each file. A server built
// per client session reads all of it from here, so two sessions never start a
// host each or undo each other's history from separate copies. What is a
// session's own (where it last read the changes, which writes were its own) is
// on the JiscribeMcpSession it opens.

import { randomUUID } from "node:crypto";
import { basename, dirname } from "node:path";

import type { AiCanvasOpOutcome, AiDocOp } from "@jiscribe/ai-tools";
import {
	applyCanvasOp,
	createCanvasOpHistory,
	type CanvasOpHistory,
} from "@jiscribe/ai-tools/apply";
import type { CanvasDoc } from "@jiscribe/doc";

import { createCallBarrier } from "./callBarrier";
import {
	createCanvasChangeLog,
	MAX_CHANGE_LOG_FILES,
	type CanvasChangeLog,
	type CanvasChangeWriter,
} from "./canvasChangeLog";
import { buildCanvasChangeReport } from "./canvasChangeReport";
import { canvasParser, canvasToolSet, docOps } from "./canvasDefinitions";
import { createCanvasFileLock, type CanvasFileLock } from "./canvasFileLock";
import {
	createEmptyCanvasDoc,
	ensureCanvasFile,
	loadCanvasFile,
	saveCanvasFile,
	serializeCanvasFile,
} from "./canvasStore";
import {
	FLUSH_EDITS_TIMEOUT_MS,
	isBrowserOpeningAllowed,
	startCanvasHost,
	type CanvasHost,
} from "./host/canvasHost";
import type { HostActions, ViewerWrite } from "./host/canvasHostTypes";
import { openBrowser, type BrowserOpenOptions } from "./host/openBrowser";
import { createPathLock } from "./pathLock";

/**
 * The lock key `open_canvas` and `close_canvas` share. Both swap the one host
 * the runtime holds, so they are let through one at a time; a NUL byte cannot
 * appear in a file name, so this key can never queue behind a real file.
 */
const HOST_LOCK_KEY = "\0canvas-host";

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
 * How many files' undo histories are kept at once. The map is only ever added
 * to, so without a cap a long session holds every file it has touched; the
 * least recently used entry goes first.
 */
const MAX_HISTORY_FILES = 64;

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
	 * @param path The file as the AI gave it; it has to be absolute and name a
	 *   canvas file, or a CanvasFileError is thrown
	 * @param options `headless: true` puts up a window nobody sees, unless a
	 *   viewer of either kind is already connected
	 * @returns The tool's reply. A canvas that opened but got no headless window
	 *   comes back as text starting with `error:` rather than as a throw
	 */
	openCanvas: (path: string, options: { headless: boolean }) => Promise<string>;
	/**
	 * Does what the close_canvas tool does: asks the windows to close and stops
	 * the host, unless a window refused to close.
	 *
	 * @returns The tool's reply; a window left open is reported as text starting
	 *   with `error:`, with the host left running
	 */
	closeCanvas: () => Promise<string>;
	/**
	 * Asks the viewers to close and folds the host up, whether or not they did.
	 * Calling it again, or with no host running, does nothing. The runtime stays
	 * usable: a later openCanvas starts a new host
	 */
	close: () => Promise<void>;
	/**
	 * Opens one MCP session's view of the runtime: the file tools through it are
	 * recorded as that session's writes, and get_changes reads from where that
	 * session last read. createJiscribeMcpServer opens one per server, so one per
	 * client connection
	 */
	openSession: () => JiscribeMcpSession;
	/** The host running now, or null before openCanvas and after it is folded up */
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
	 * @param path The file as the AI gave it; it has to be absolute and name a
	 *   canvas file, or a CanvasFileError is thrown
	 * @param options `headless: true` puts up a window nobody sees, unless a
	 *   viewer of either kind is already connected
	 * @returns The tool's reply, as JiscribeMcpRuntime's openCanvas gives it
	 */
	openCanvas: (path: string, options: { headless: boolean }) => Promise<string>;
	/**
	 * Applies one document operation to one file under its lock, writing it back
	 * only when the operation changed the document, recording it for undo and in
	 * the change log as this session's write.
	 *
	 * @param path The file as the AI gave it, resolved by toCanvasFilePath
	 * @param op The operation; a read-only one leaves the file and the undo
	 *   history untouched. `listTypes` does not read the file at all, so it
	 *   answers for a missing or unparseable one and does not count as touching it
	 */
	applyDocOpToFile: (path: string, op: AiDocOp) => Promise<AiCanvasOpOutcome>;
	/** The gate every other tool naming a canvas file goes through (see CanvasFileLock) */
	withCanvasFileLock: CanvasFileLock;
	/**
	 * What get_changes answers: the writes to one file from a position on, oldest
	 * first, as JSON text (see buildCanvasChangeReport).
	 *
	 * @param path The file as the AI gave it, resolved by toCanvasFilePath. It is
	 *   read first, so a change made outside since the last look is the newest
	 *   entry; a file that cannot be read throws as the other file tools do
	 * @param since A position a reply gave earlier. Omitted, the session's own:
	 *   where its last call without `since` got to, else where it first touched
	 *   the file. Only a call without it moves the session's position on
	 */
	readChanges: (path: string, since: string | undefined) => Promise<string>;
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
	const withHostLock = <T>(task: () => Promise<T>): Promise<T> =>
		callBarrier.track(() => withPathLock(HOST_LOCK_KEY, task));

	// undo can only go back while things are "as the AI left them", so the history
	// is held per edited file
	const historyByPath = new Map<string, CanvasOpHistory>();
	const rememberHistory = (
		filePath: string,
		history: CanvasOpHistory,
	): void => {
		// Re-inserting puts it back at the end, which makes the Map's own order a
		// least-recently-used one
		historyByPath.delete(filePath);
		historyByPath.set(filePath, history);
		if (historyByPath.size > MAX_HISTORY_FILES) {
			const oldestPath = historyByPath.keys().next().value;
			if (oldestPath !== undefined) {
				historyByPath.delete(oldestPath);
			}
		}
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
	): Promise<AiCanvasOpOutcome> => {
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
			let nextDoc: CanvasDoc | null = null;
			// A read leaves no step to take back, so it neither creates a history nor
			// counts as a use of one (which would push a real one out of the cap)
			const history = historyByPath.get(filePath) ?? createCanvasOpHistory();
			const outcome = applyCanvasOp(
				op,
				{
					getDoc: () => nextDoc ?? loadedDoc,
					replaceDoc: (replacement) => {
						nextDoc = replacement;
					},
				},
				history,
				docOps,
				canvasToolSet,
			);
			if (nextDoc !== null) {
				rememberHistory(filePath, history);
				try {
					await saveCanvasFile(filePath, nextDoc, loaded);
				} catch (error) {
					// The file still holds what it held, so the history is put back the
					// way it was. Left as it is, its newest entry would describe a
					// document nobody wrote, and every later undo would be refused as
					// someone else's work
					if (op.kind === "undo") {
						// undo took its entry out; nextDoc is what that entry held before,
						// and the file still holds what it recorded after
						history.push(nextDoc, loadedDoc);
					} else {
						history.pop(nextDoc);
					}
					throw error;
				}
				observeToolWrite(filePath, nextDoc, {
					kind: "tool",
					sessionId: session.sessionId,
					isUndo: op.kind === "undo",
				});
			}
			return outcome;
		});
	};

	/**
	 * Does what the open_canvas tool does (see JiscribeMcpRuntime's openCanvas).
	 *
	 * @param onFileLocked Run under the file's lock once the file exists, before
	 *   the lock is let go; a session marks the file touched here. It must not
	 *   take that lock itself, which it is already inside
	 */
	const openCanvas = (
		path: string,
		{ headless }: { headless: boolean },
		onFileLocked?: (filePath: string) => Promise<void>,
	): Promise<string> =>
		withHostLock(async () => {
			const { filePath, isCreated } = await withCanvasFileLock(
				path,
				async (resolvedPath) => {
					const isFileCreated = await ensureCanvasFile(resolvedPath);
					await onFileLocked?.(resolvedPath);
					return { filePath: resolvedPath, isCreated: isFileCreated };
				},
			);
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
			await host.openFile(basename(filePath));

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
				return `${state} ${basename(filePath)} — viewer: ${host.url}`;
			}
			const outcome = await host.openHeadlessViewer();
			if (!outcome.ok) {
				return `error: ${state} ${basename(filePath)}, but no headless viewer could be opened, so the tools that need a canvas on screen have nothing to work with: ${outcome.reason}`;
			}
			const openedIn = outcome.didOpenWindow
				? "a headless viewer (nothing is on the user's screen)"
				: "the viewer window already open";
			return `${state} ${basename(filePath)} in ${openedIn} — viewer: ${host.url}`;
		});

	const closeCanvas = (): Promise<string> =>
		withHostLock(async () => {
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
		});

	const close = async (): Promise<void> => {
		const started = host;
		if (started === null) {
			return;
		}
		host = null;
		// Ask the windows to close before the connections are cut. A headless one
		// has no person to close it, and a window told nothing would only spend
		// its time looking for a host to reconnect to
		await started.closeViewers();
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
		close,
		openSession,
		getHost: () => host,
		waitForEarlierCalls: callBarrier.waitForTrackedCalls,
	};
}
