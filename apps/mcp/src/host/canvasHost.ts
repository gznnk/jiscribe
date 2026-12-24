// A local host that shows the diagram the AI drew, on the spot, and lets a person
// fix it there. It brings up HTTP + WebSocket inside the MCP process and opens the
// viewer in a browser.
//
// This file is where the parts are wired together and nothing else lives:
//
// - listenOnAvailablePort: the port the HTTP server ends up on
// - viewerRegistry: the windows connected, and the host's lifetime hanging off them
// - fileMirror: the file on display, watched outwards and written back inwards
// - viewerRequestBroker: the requestId round trips, one broker per kind of question
// - headlessLauncher: the window-less browsers, one launcher for the AI's headless
//   viewer and one for the drawer
//
// The single source of truth is one .jis file in the workspace. Only the queries
// the file has no answer for (capture, camera, selection, measurement, an image
// export) are put to the windows under a requestId (runHandleOp), each one after
// the file on display has been passed on and naming the revision to be drawn
// first; the one other
// round trip is the flush the windows are asked for before the file on display
// changes (flushViewers).
//
// The window is either one a person looks at or a headless one the AI looks
// through. Both are viewers as far as everything here is concerned; where they
// differ is that a headless one has nobody to close it, so closing goes through the
// closeViewer frame rather than the browser's window.
//
// The drawer is a third kind and no viewer: a headless window of the same page
// that draws an image carrying its diagram (drawDocImage), for a document tool or
// for a person's save of an image on display. It is sent no file and asked nothing
// else, so it never answers for the person's window, and its image reads go
// through a grant on the drawn image's directory rather than the workspace.

import { randomUUID } from "node:crypto";
import path from "node:path";

import {
	resolveRenderBackground,
	resolveRenderContentMargin,
	RENDER_DEFAULT_SCALE,
} from "@jiscribe/doc-tools/file";
import { WebSocketServer } from "ws";

import type {
	CanvasHost,
	CanvasHostOptions,
	DrawDocImageOutcome,
	HandleOpOutcome,
	HeadlessViewerOutcome,
} from "./canvasHostTypes";
import { createFileMirror } from "./fileMirror";
import { createHeadlessLauncher } from "./headlessLauncher";
import { createViewerHttpServer } from "./httpServer";
import { listenOnAvailablePort } from "./listenOnAvailablePort";
import { openBrowser } from "./openBrowser";
import { isAllowedHostHeader, isAllowedOrigin } from "./requestGuards";
import { resolveViewerAssets } from "./viewerAssets";
import { createViewerRegistry } from "./viewerRegistry";
import { createViewerRequestBroker } from "./viewerRequestBroker";
import {
	DRAWER_VIEWER_QUERY,
	HEADLESS_VIEWER_QUERY,
	isCanvasHostClientMessage,
	isDrawerViewerSearch,
	isHeadlessViewerSearch,
	type DrawDocOp,
} from "../shared/canvasHostProtocol";
import {
	INVALID_SESSION_STATUS,
	MAX_WRITE_BODY_BYTES,
	SESSION_TOKEN_QUERY_PARAM,
} from "../shared/fileApiRoute";

export type {
	CanvasHost,
	CanvasHostOptions,
	DrawDocImageOutcome,
	HandleOpOutcome,
	HeadlessViewerOutcome,
	ViewerCloseOutcome,
} from "./canvasHostTypes";

/** The port tried first; a taken port hands over to the next one up */
const DEFAULT_PORT = 5190;

/**
 * How long to wait before giving up on the viewer answering a handleOpRequest. The
 * answer comes back even while a person is mid-drag, so the only thing this catches
 * is a frozen tab
 */
const HANDLE_OP_TIMEOUT_MS = 15_000;

/**
 * How long drawDocImage waits for the drawer's image: the document mounted twice,
 * each time waited out for its fonts and up to IMAGE_SETTLE_DEADLINE_MS
 * (@jiscribe/doc-tools/render-settle) for its images, then encoded
 */
const DRAW_DOC_TIMEOUT_MS = 60_000;

/**
 * How long openFile waits for the windows to write out the edits they have
 * buffered before it moves to another file. A window answers after one write round
 * trip (plus one already in flight); the rest is room, since running out costs a
 * person's last edit while waiting only holds up a file switch
 */
export const FLUSH_EDITS_TIMEOUT_MS = 3_000;

/**
 * Why an image could not be drawn when no drawer could be put up.
 *
 * @param launchFailure The reason the drawer's open gave
 */
export const describeDrawerUnavailable = (launchFailure: string): string =>
	`no browser could be started to draw the image: ${launchFailure}`;

/**
 * Whether a window may be put on the user's screen. `JISCRIBE_MCP_NO_OPEN` is the
 * escape hatch for a machine with no browser; it is read on every open rather than
 * once at startup, so it holds wherever the call comes from
 */
export const isBrowserOpeningAllowed = (): boolean =>
	(process.env.JISCRIBE_MCP_NO_OPEN ?? "") === "";

/**
 * Reads the session token off a WebSocket URL.
 *
 * @param requestUrl The upgrade request's target, which carries no origin
 * @returns The token as written, or null when the URL carries none
 */
const readSessionTokenQuery = (requestUrl: string | undefined): string | null =>
	new URLSearchParams(readSearch(requestUrl)).get(SESSION_TOKEN_QUERY_PARAM);

/**
 * The query of a request target, without its `?`. Done by hand rather than with
 * URL, which throws on a target it cannot parse
 *
 * @param requestUrl The upgrade request's target, or undefined when it has none
 */
const readSearch = (requestUrl: string | undefined): string => {
	const url = requestUrl ?? "";
	const queryIndex = url.indexOf("?");
	return queryIndex < 0 ? "" : url.slice(queryIndex + 1);
};

/**
 * Starts the canvas host. It brings up HTTP + WebSocket and opens the viewer in a
 * browser (by default Chromium's `--app=`, which gives a window with no frame and
 * no tabs).
 *
 * @param options workspaceRoot must be an absolute path; the viewer never touches a
 *   file outside that directory
 * @returns The started host. Nothing is on display yet, so call openFile next
 */
export async function startCanvasHost(
	options: CanvasHostOptions,
): Promise<CanvasHost> {
	const workspaceRoot = path.resolve(options.workspaceRoot);
	const { viewerHtml, viewerScriptHashes, assetRootPath } =
		resolveViewerAssets();

	// One token per host, handed out at /api/session and demanded of every write and
	// every WebSocket. A window left over from the host that served another
	// workspace on this port reconnects with the token it was given, is refused, and
	// rejoins once it has picked this host's up
	const sessionToken = randomUUID();
	// The directory each draw in the air may read images out of, by its grant
	const drawGrantDirectories = new Map<string, string>();
	const server = createViewerHttpServer({
		workspaceRoot,
		viewerHtml,
		viewerScriptHashes,
		assetRootPath,
		sessionToken,
		writeOpenFile: (relPath, body, ifMatch) =>
			fileMirror.writeOpenFile(relPath, body, ifMatch),
		findDrawGrantDirectory: (drawGrant) =>
			drawGrantDirectories.get(drawGrant) ?? null,
		hostActions: options.hostActions,
	});
	const port = await listenOnAvailablePort(
		server,
		options.port ?? DEFAULT_PORT,
	);
	// The address it binds, rather than a name: a machine that resolves localhost to
	// ::1 first would otherwise be sent to whatever listens on that port there
	const url = `http://127.0.0.1:${port}`;

	let isClosed = false;
	const viewerRegistry = createViewerRegistry({
		onViewersGone: options.onViewersGone,
		idleShutdownDelayMs: options.idleShutdownDelayMs,
		isHostClosed: () => isClosed,
	});

	const webSocketServer = new WebSocketServer({
		server,
		path: "/ws",
		// ws would otherwise take 100MB from any page on this machine before looking
		maxPayload: MAX_WRITE_BODY_BYTES,
		verifyClient: ({ req }, done) => {
			// The port the upgrade arrived on is this server's own, the same way the
			// HTTP handler reads it
			const listeningPort = req.socket.localPort ?? 0;
			if (!isAllowedHostHeader(req.headers.host, listeningPort)) {
				done(false, 400, "unexpected Host header");
				return;
			}
			const originHeader = req.headers.origin;
			// A browser always puts an Origin on a WebSocket, so a missing one is a
			// client that is not a browser (a test, a script) and is taken as it
			// comes; a foreign one is a page on another site reaching in
			if (
				originHeader !== undefined &&
				!isAllowedOrigin(originHeader, listeningPort)
			) {
				done(false, 403, "unexpected Origin header");
				return;
			}
			if (readSessionTokenQuery(req.url) !== sessionToken) {
				done(false, INVALID_SESSION_STATUS, "invalid session token");
				return;
			}
			done(true);
		},
	});

	const handleOpBroker = createViewerRequestBroker<HandleOpOutcome>();
	const flushBroker = createViewerRequestBroker<void>();

	/**
	 * Asks every open window to write out what it is holding, and waits for the
	 * answers.
	 *
	 * @param timeoutMs How long to wait before going on without the windows that
	 *   stayed silent
	 */
	const flushViewers = async (timeoutMs: number): Promise<void> => {
		const askedSockets = viewerRegistry.openSockets();
		if (askedSockets.length === 0) {
			return;
		}
		await flushBroker.ask({
			askedSockets,
			calcFrame: (requestId) => ({ type: "flushEdits", requestId }),
			timeoutMs,
			calcTimeoutOutcome: () => undefined,
			calcAllDoneOutcome: () => undefined,
		});
	};

	const fileMirror = createFileMirror({
		workspaceRoot,
		broadcast: viewerRegistry.broadcast,
		withFileLock: options.withFileLock,
		flushEdits: () =>
			flushViewers(options.flushEditsTimeoutMs ?? FLUSH_EDITS_TIMEOUT_MS),
		onViewerWrite: options.onViewerWrite,
		drawImage: (request) => drawViewerSave(request),
	});

	webSocketServer.on("connection", (socket, request) => {
		const search = readSearch(request.url);
		// The drawer's URL carries the headless query too, so it is told apart first
		const isDrawer = isDrawerViewerSearch(search);
		if (isDrawer) {
			viewerRegistry.registerDrawer(socket);
		} else {
			viewerRegistry.register(socket, isHeadlessViewerSearch(search));
		}
		socket.on("message", (data) => {
			let frame: unknown;
			try {
				frame = JSON.parse(String(data));
			} catch {
				return;
			}
			if (!isCanvasHostClientMessage(frame)) {
				return;
			}
			if (frame.type === "handleOpResult") {
				handleOpBroker.answer(frame.requestId, socket, {
					ok: frame.ok,
					text: frame.text,
					...(frame.imagePngBase64 === undefined
						? {}
						: { imagePngBase64: frame.imagePngBase64 }),
					...(frame.exportedImageBase64 === undefined
						? {}
						: { exportedImageBase64: frame.exportedImageBase64 }),
					...(frame.textMeasurement === undefined
						? {}
						: { textMeasurement: frame.textMeasurement }),
				});
				return;
			}
			if (frame.type === "editsDropped") {
				// The relPath is the window's word, so it is used only once it is known
				// to name the file on display
				if (frame.relPath !== fileMirror.getOpenPath()) {
					return;
				}
				try {
					options.onViewerEditsDropped?.({
						filePath: path.resolve(workspaceRoot, frame.relPath),
						dropped: frame.dropped,
					});
				} catch (error) {
					// stdout carries the MCP protocol, so nothing but stderr can be written to
					console.error("failed to record the edits a merge dropped:", error);
				}
				return;
			}
			flushBroker.answer(frame.requestId, socket);
		});
		// ws emits a frame that breaks the protocol (an oversized one, a bad opcode)
		// here and closes the socket itself; unheard, it would take the whole MCP
		// process down with it
		socket.on("error", () => {});
		socket.on("close", () => {
			viewerRegistry.unregister(socket);
			// A window that left wrote out what it could on its way (beforeunload), and
			// there is nothing more to wait for either way
			flushBroker.dropSocket(socket);
			handleOpBroker.dropSocket(socket);
		});
		// The order connections arrive in does not matter: if a file to open is
		// already chosen, send it right away. Never to the drawer: drawing a
		// person's file it has no use for could throw there, and a headless page
		// closes itself on a canvas error, taking its draws with it
		const openingMessage = isDrawer ? null : fileMirror.calcOpenCanvasMessage();
		if (openingMessage !== null) {
			socket.send(JSON.stringify(openingMessage));
		}
	});

	const launchBrowser = options.launchBrowser ?? openBrowser;
	const headlessLauncher = createHeadlessLauncher({
		launchUrl: `${url}?${HEADLESS_VIEWER_QUERY}`,
		launchBrowser,
		isConnected: () => viewerRegistry.countOpenSockets() > 0,
		waitForConnection: viewerRegistry.waitForViewer,
		settleWaitsOnFailure: () => {
			viewerRegistry.settleViewerWaiters(false);
		},
		isHostClosed: () => isClosed,
		connectTimeoutMs: options.headlessConnectTimeoutMs,
	});
	const drawerLauncher = createHeadlessLauncher({
		launchUrl: `${url}?${HEADLESS_VIEWER_QUERY}&${DRAWER_VIEWER_QUERY}`,
		launchBrowser,
		isConnected: () => viewerRegistry.openDrawerSockets().length > 0,
		waitForConnection: viewerRegistry.waitForDrawer,
		settleWaitsOnFailure: () => {
			viewerRegistry.settleDrawerWaiters(false);
		},
		isHostClosed: () => isClosed,
		connectTimeoutMs: options.headlessConnectTimeoutMs,
	});

	/**
	 * The closeDrawer under way, which an open waits out: until its windows have
	 * gone they still count as connected, and a draw sent to one is lost with it
	 */
	let drawerClosing: Promise<void> | null = null;

	const closeDrawer = (): Promise<void> => {
		const closing = (async () => {
			// The frame goes out whether or not there was a process to kill: the
			// desktop app's hidden window hands none over, and the frame is all that
			// closes it
			drawerLauncher.killBrowser();
			await viewerRegistry.closeSockets(viewerRegistry.openDrawerSockets());
		})();
		const tracked = closing.finally(() => {
			if (drawerClosing === tracked) {
				drawerClosing = null;
			}
		});
		drawerClosing = tracked;
		return tracked;
	};

	const openDrawer = async (): Promise<HeadlessViewerOutcome> => {
		while (drawerClosing !== null) {
			await drawerClosing.catch(() => undefined);
		}
		return await drawerLauncher.open();
	};

	const drawDocImage: CanvasHost["drawDocImage"] = async ({
		doc,
		docDirPath,
		format,
	}) => {
		const askedSockets = viewerRegistry.openDrawerSockets();
		if (askedSockets.length === 0) {
			return {
				ok: false,
				reason: "no drawer window is connected to draw the image",
			};
		}
		const { doc: docToDraw, transparent } = resolveRenderBackground(doc, null);
		const margin = resolveRenderContentMargin(docToDraw);
		const imageGrant = randomUUID();
		drawGrantDirectories.set(imageGrant, docDirPath);
		try {
			const op: DrawDocOp = {
				kind: "drawDoc",
				docText: JSON.stringify(docToDraw),
				...(margin === undefined ? {} : { margin }),
				transparentBackground: transparent,
				imageGrant,
				...(format === "png"
					? { format, scale: RENDER_DEFAULT_SCALE }
					: { format }),
			};
			const outcome = await handleOpBroker.ask({
				askedSockets,
				calcFrame: (requestId) => ({
					type: "handleOpRequest",
					requestId,
					op,
				}),
				timeoutMs: DRAW_DOC_TIMEOUT_MS,
				calcTimeoutOutcome: () => ({
					ok: false,
					text: `the drawer window did not draw the image within ${DRAW_DOC_TIMEOUT_MS / 1000} s`,
				}),
				calcAllDoneOutcome: () => ({
					ok: false,
					text: "the drawer window was closed before it drew the image",
				}),
			});
			if (!outcome.ok) {
				return { ok: false, reason: outcome.text };
			}
			if (outcome.exportedImageBase64 === undefined) {
				return {
					ok: false,
					reason:
						"the drawer window answered without an image, which an outdated viewer build does",
				};
			}
			return {
				ok: true,
				image: new Uint8Array(
					Buffer.from(outcome.exportedImageBase64, "base64"),
				),
				placeholderNote: outcome.text === "" ? null : outcome.text,
			};
		} finally {
			drawGrantDirectories.delete(imageGrant);
		}
	};

	/**
	 * Draws a person's save of the image on display: puts the drawer up when none
	 * is connected, then draws. The owner is told before the drawer is opened and
	 * once the draw has settled (onViewerSaveDraw); nothing of the owner's is
	 * locked, since the owner may hold its own locks waiting on this save (a flush
	 * before a file switch, a window closing)
	 */
	const drawViewerSave = async (
		request: Parameters<CanvasHost["drawDocImage"]>[0],
	): Promise<DrawDocImageOutcome> => {
		let endDraw: (() => void) | null = null;
		try {
			endDraw = options.onViewerSaveDraw?.() ?? null;
		} catch (error) {
			console.error("failed to report a person's save being drawn:", error);
		}
		try {
			const drawer = await openDrawer();
			if (!drawer.ok) {
				return {
					ok: false,
					reason: describeDrawerUnavailable(drawer.reason),
				};
			}
			return await drawDocImage(request);
		} finally {
			try {
				endDraw?.();
			} catch (error) {
				console.error("failed to report a person's save drawn:", error);
			}
		}
	};

	// shouldOpenBrowser is about this moment alone: a host started for a headless
	// window puts nothing up now, and still opens one later if asked
	if (options.shouldOpenBrowser ?? isBrowserOpeningAllowed()) {
		launchBrowser(url, {});
	}

	return {
		url,
		workspaceRoot,
		openFile: fileMirror.openFile,
		getOpenPath: fileMirror.getOpenPath,
		flushViewers,
		runHandleOp: async (op, timeoutMs = HANDLE_OP_TIMEOUT_MS) => {
			// The watch would get a tool's write to the windows one poll later, and the
			// op would be answered against the drawing from before it
			const fileSync = await fileMirror.syncOpenFile();
			if (fileSync.kind === "unreadable") {
				return {
					ok: false,
					text: `the file on display, ${fileSync.relPath}, cannot be read, so the viewer has nothing current to answer from: ${fileSync.reason}`,
				};
			}
			// Ask every open tab and take the first answer.
			//
			// Not narrowing it to one, because the socket on the other end is not
			// necessarily "the screen being looked at". The viewer reconnects on its
			// own once cut off, so a tab left open and forgotten in an earlier session
			// joins the new host later. Such a tab may be an old build that does not
			// know handleOpRequest, and asking only that one times out silently.
			const askedSockets = viewerRegistry.openSockets();
			if (askedSockets.length === 0) {
				return {
					ok: false,
					text: "no canvas viewer is connected, so there is nothing on screen to capture, move, select, or measure; open one with open_canvas and keep the browser tab open",
				};
			}
			const outcome = await handleOpBroker.ask({
				askedSockets,
				calcFrame: (requestId) => ({
					type: "handleOpRequest",
					requestId,
					op,
					...(fileSync.kind === "synced"
						? { expectedRevision: fileSync.revision }
						: {}),
				}),
				timeoutMs,
				calcTimeoutOutcome: () => ({
					ok: false,
					text: "the canvas viewer did not answer in time",
				}),
				calcAllDoneOutcome: () => ({
					ok: false,
					text: "the canvas viewer was closed before it could answer",
				}),
			});
			return fileSync.kind === "synced"
				? { ...outcome, relPath: fileSync.relPath, revision: fileSync.revision }
				: outcome;
		},
		closeViewers: () =>
			viewerRegistry.closeSockets(viewerRegistry.openSockets()),
		hasVisibleViewer: viewerRegistry.hasVisibleViewer,
		openVisibleViewer: () => {
			if (!isBrowserOpeningAllowed()) {
				return;
			}
			launchBrowser(url, {});
		},
		openHeadlessViewer: headlessLauncher.open,
		openDrawer,
		closeDrawer,
		drawDocImage,
		waitForViewer: viewerRegistry.waitForViewer,
		hasHeadlessViewer: viewerRegistry.hasHeadlessViewer,
		close: async () => {
			if (isClosed) {
				return;
			}
			// Marked closed before anything is awaited, so a second call on the way
			// in leaves at the guard above
			isClosed = true;
			viewerRegistry.settleViewerWaiters(false);
			viewerRegistry.settleDrawerWaiters(false);
			// Only the headless windows and the drawer are asked to close: a person's
			// window is left to reconnect to the next host, which a workspace switch
			// relies on. The kill comes before any wait, since the process is ended
			// outright shortly after the waits are due (FORCED_EXIT_DELAY_MS in
			// index.ts); the frame still goes out because a Windows-side browser
			// launched from WSL outlives the kill (it only takes the interop proxy).
			// The two waits run side by side, so the drawer adds none to the bound
			await Promise.all([
				(async () => {
					if (headlessLauncher.killBrowser()) {
						await viewerRegistry.closeSockets(
							viewerRegistry.openHeadlessSockets(),
						);
					}
				})(),
				closeDrawer(),
			]);
			viewerRegistry.cancelIdleShutdown();
			fileMirror.stopWatching();
			handleOpBroker.settleAll({
				ok: false,
				text: "the canvas host was shut down before the viewer answered",
			});
			// Nothing written after this point would reach the file API anyway, so a
			// flush still in the air is let go rather than waited out
			flushBroker.settleAll(undefined);
			// Cut without waiting for the closing handshake. The decision to tear down
			// is already made, so there is no point being held up by the other end (a
			// window that has already closed, or a tab that does not respond)
			viewerRegistry.terminateAll();
			await new Promise<void>((resolve) => {
				webSocketServer.close(() => {
					resolve();
				});
			});
			await new Promise<void>((resolve) => {
				server.close(() => {
					resolve();
				});
				// close() does not return until the connections still up are cut. The
				// browser holds keep-alive open, so waiting means never tearing down
				server.closeAllConnections();
			});
		},
	};
}
