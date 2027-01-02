// The one socket to the canvas host: getting it up, getting it back after the host
// restarts, and handing each frame to whoever answers it.
//
// The frames that expect an answer (a flush, a query about the drawn result) are
// answered here, so the protocol stays inside this file; what the answer is comes
// from the handlers the page passes in.

import type { AiCanvasOpOutcome } from "@jiscribe/ai-tools";
import { useCallback, useEffect, useRef, useState } from "react";

import { fetchSession } from "./files";
import { isConnectedToDocHost, type HostConnection } from "./hostConnection";
import type { DocIdentity } from "./ownEcho";
import type {
	CanvasHostClientMessage,
	ViewerOp,
} from "../shared/canvasHostProtocol";
import {
	DRAWER_VIEWER_QUERY,
	HEADLESS_VIEWER_QUERY,
	isCanvasHostServerMessage,
} from "../shared/canvasHostProtocol";
import type { DroppedCanvasEdits } from "../shared/canvasMergeConflict";
import { SESSION_TOKEN_QUERY_PARAM } from "../shared/fileApiRoute";
import type { SessionApiResponse } from "../shared/hostActionsRoute";

/**
 * The reconnect interval. Coming back across a host restart is all it has to do, so
 * it grows modestly
 */
const RECONNECT_BASE_DELAY_MS = 1_000;
const RECONNECT_MAX_DELAY_MS = 5_000;

/**
 * How long a headless window keeps trying to reconnect before closing itself.
 * This is a liveness check on the host, not an idle timeout: the AI may spend
 * minutes thinking without saying a word, and the window has to stay open through
 * that. The reconnect backoff tops out at 5 seconds, so 15 seconds of silence is
 * several failed attempts in a row, which a host that was merely restarting on
 * the same port would have answered.
 * Without this, a window nobody can see would sit there for as long as the machine
 * runs, since there is no one to close it
 */
const HEADLESS_GIVE_UP_MS = 15_000;

/** What a handleOpRequest is answered with: an ai-tools outcome, or an export's */
export type ViewerOpOutcome = AiCanvasOpOutcome & {
	/**
	 * The exported file's bytes (base64), present only for a successful
	 * exportImage or drawDoc
	 */
	exportedImageBase64?: string;
};

export type CanvasHostSocketOptions = {
	/**
	 * Whether this window is the AI's eye rather than one a person is looking at.
	 * It goes on the socket URL for the host to tell the two apart, and it is what
	 * decides whether an unreachable host ends in the window closing itself
	 */
	isHeadlessWindow: boolean;
	/**
	 * Whether this window is the drawer. It goes on the socket URL beside the
	 * headless query, for the host to keep it apart from the viewers
	 */
	isDrawerWindow: boolean;
	/**
	 * An openCanvas or docChanged frame: the document to draw — its file and the
	 * token of the host that sent it, which is what the write back has to quote —
	 * its text and revision
	 */
	onDocFrame: (
		identity: DocIdentity,
		docText: string,
		revision: string,
	) => void;
	/**
	 * A file the host could not read: the document, named the way onDocFrame names
	 * it, and the reason the host gave
	 */
	onDocError: (identity: DocIdentity, message: string) => void;
	/**
	 * Whether the host shows the file view-only, from every openCanvas, docChanged
	 * and docError (false when the frame carries none). Apart from onDocFrame, so
	 * that a frame dropped there as this window's own echo still carries it
	 */
	onViewOnly: (isViewOnly: boolean) => void;
	/** A request to close this window. Nothing is sent back */
	onCloseViewer: () => void;
	/**
	 * A request to write out the edits still on the debounce. The host is told it
	 * is done once this settles, whether or not the write went through
	 */
	onFlushEdits: () => Promise<unknown>;
	/**
	 * A query about the drawn result, whose outcome goes back under its request id.
	 * The revision, when the host named one, is the file's text the canvas is to
	 * have drawn before the op runs
	 */
	onHandleOp: (
		op: ViewerOp,
		expectedRevision: string | undefined,
	) => Promise<ViewerOpOutcome>;
};

export type CanvasHostSocketState = {
	/** Whether the socket is up, which is what the file label's badge shows */
	isConnected: boolean;
	/**
	 * The session read on the last connect, null before the first: the token an
	 * action request carries, and the actions the host's owner offers (what
	 * ./HostMenu draws). Kept across a drop, so the menu stays while the page
	 * reconnects; a request made meanwhile fails and says so
	 */
	hostSession: SessionApiResponse | null;
	/**
	 * Tells the host which of a person's edits a merge dropped (see
	 * SendEditsDropped). The same function for as long as the page is mounted
	 */
	sendEditsDropped: SendEditsDropped;
};

/**
 * Tells the host of a person's edits a merge dropped, for get_changes to report.
 * Sent only while the socket is up to the very host the merged document came
 * from; otherwise nothing is sent, and it is not sent again later.
 *
 * @param identity The document the merge was made on: its relPath is the file
 *   named, and its session token has to be that of the host connected now, or a
 *   page that has moved to another host would record it against a file of the
 *   same name there
 * @param dropped What the merge named, already capped to MAX_DROPPED_EDITS
 */
export type SendEditsDropped = (
	identity: DocIdentity,
	dropped: DroppedCanvasEdits,
) => void;

/**
 * Keeps this page attached to the canvas host for as long as it is mounted.
 *
 * @param options The handlers each frame is passed to, plus what this window is
 *   (headless or a person's). The handlers are
 *   read at frame time, so they may be fresh objects on every render — the socket
 *   is not reconnected over them
 * @returns Whether the socket is up, the session the host announced on the
 *   last connect, and how to send what is not an answer to a frame (see
 *   CanvasHostSocketState)
 */
export function useCanvasHostSocket(
	options: CanvasHostSocketOptions,
): CanvasHostSocketState {
	const [isConnected, setIsConnected] = useState(false);
	const [hostSession, setHostSession] = useState<SessionApiResponse | null>(
		null,
	);
	// Read rather than closed over, so that the connection outlives the identity of
	// the handlers
	const optionsRef = useRef(options);
	useEffect(() => {
		optionsRef.current = options;
	});
	// Set and cleared with the socket, so the token beside it is always that
	// socket's own (hostSession is not: it changes before the new socket exists
	// and outlives a drop)
	const connectionRef = useRef<HostConnection | null>(null);

	const sendEditsDropped = useCallback<SendEditsDropped>(
		(identity, dropped) => {
			const connection = connectionRef.current;
			if (connection === null || !isConnectedToDocHost(connection, identity)) {
				return;
			}
			const message: CanvasHostClientMessage = {
				type: "editsDropped",
				relPath: identity.relPath,
				dropped,
			};
			connection.socket.send(JSON.stringify(message));
		},
		[],
	);

	useEffect(() => {
		const { isHeadlessWindow, isDrawerWindow } = optionsRef.current;
		// The queries go on the socket as well as the page: they are how the host
		// tells a window nobody can see, and the drawer, from one a person is
		// looking at
		const windowKindQuery = `${isHeadlessWindow ? `&${HEADLESS_VIEWER_QUERY}` : ""}${isDrawerWindow ? `&${DRAWER_VIEWER_QUERY}` : ""}`;
		let isDisposed = false;
		let reconnectDelayMs = RECONNECT_BASE_DELAY_MS;
		let reconnectTimer: number | null = null;
		let giveUpTimer: number | null = null;

		const cancelGiveUp = (): void => {
			if (giveUpTimer !== null) {
				window.clearTimeout(giveUpTimer);
				giveUpTimer = null;
			}
		};

		/**
		 * Puts the next attempt on the clock, and starts a headless window counting
		 * towards closing itself. A socket that closed and a token that could not be
		 * fetched arrive here alike: either way the host is not answering
		 */
		const scheduleReconnect = (): void => {
			setIsConnected(false);
			if (isHeadlessWindow && giveUpTimer === null) {
				giveUpTimer = window.setTimeout(() => {
					giveUpTimer = null;
					window.close();
				}, HEADLESS_GIVE_UP_MS);
			}
			reconnectTimer = window.setTimeout(() => {
				reconnectTimer = null;
				void connect();
			}, reconnectDelayMs);
			reconnectDelayMs = Math.min(reconnectDelayMs * 2, RECONNECT_MAX_DELAY_MS);
		};

		const send = (
			openSocket: WebSocket,
			message: CanvasHostClientMessage,
		): void => {
			if (openSocket.readyState !== WebSocket.OPEN) {
				return;
			}
			openSocket.send(JSON.stringify(message));
		};

		const connect = async (): Promise<void> => {
			// The session is read again on every attempt rather than held on to: the
			// host this page reconnects to is not necessarily the one it first met
			let session: SessionApiResponse;
			try {
				session = await fetchSession();
			} catch {
				if (!isDisposed) {
					scheduleReconnect();
				}
				return;
			}
			if (isDisposed) {
				return;
			}
			setHostSession(session);
			const sessionToken = session.token;
			const openedSocket = new WebSocket(
				`${window.location.protocol === "https:" ? "wss" : "ws"}://${window.location.host}/ws?${SESSION_TOKEN_QUERY_PARAM}=${encodeURIComponent(sessionToken)}${windowKindQuery}`,
			);
			connectionRef.current = { socket: openedSocket, sessionToken };

			openedSocket.addEventListener("open", () => {
				if (isDisposed) {
					return;
				}
				reconnectDelayMs = RECONNECT_BASE_DELAY_MS;
				cancelGiveUp();
				setIsConnected(true);
			});
			openedSocket.addEventListener("message", (event) => {
				let frame: unknown;
				try {
					frame = JSON.parse(String(event.data));
				} catch {
					return;
				}
				if (!isCanvasHostServerMessage(frame)) {
					return;
				}
				const handlers = optionsRef.current;
				switch (frame.type) {
					case "openCanvas":
					case "docChanged":
						handlers.onViewOnly(frame.viewOnly ?? false);
						handlers.onDocFrame(
							{ sessionToken, relPath: frame.relPath },
							frame.docText,
							frame.revision,
						);
						break;
					case "docError":
						handlers.onViewOnly(frame.viewOnly ?? false);
						handlers.onDocError(
							{ sessionToken, relPath: frame.relPath },
							frame.message,
						);
						break;
					case "closeViewer":
						handlers.onCloseViewer();
						break;
					case "flushEdits": {
						const { requestId } = frame;
						// The host is about to move to another file, after which this
						// window's write would be refused. A failed write has already been
						// said on screen, so the answer goes out either way rather than
						// leaving the host to sit out its timeout
						void handlers.onFlushEdits().finally(() => {
							send(openedSocket, { type: "flushed", requestId });
						});
						break;
					}
					case "handleOpRequest": {
						const { requestId, op, expectedRevision } = frame;
						void handlers.onHandleOp(op, expectedRevision).then((outcome) => {
							send(openedSocket, {
								type: "handleOpResult",
								requestId,
								ok: outcome.ok,
								text: outcome.text,
								...(outcome.imagePngBase64 === undefined
									? {}
									: { imagePngBase64: outcome.imagePngBase64 }),
								...(outcome.exportedImageBase64 === undefined
									? {}
									: { exportedImageBase64: outcome.exportedImageBase64 }),
								...(outcome.textMeasurement === undefined
									? {}
									: { textMeasurement: outcome.textMeasurement }),
							});
						});
						break;
					}
				}
			});
			openedSocket.addEventListener("close", () => {
				// A socket whose close lands after the reconnect that replaced it must
				// not clear the live one, which the cleanup would then leave open
				if (connectionRef.current?.socket === openedSocket) {
					connectionRef.current = null;
				}
				if (isDisposed) {
					return;
				}
				scheduleReconnect();
			});
		};

		void connect();

		return () => {
			isDisposed = true;
			cancelGiveUp();
			if (reconnectTimer !== null) {
				window.clearTimeout(reconnectTimer);
			}
			connectionRef.current?.socket.close();
			connectionRef.current = null;
		};
	}, []);

	return { isConnected, hostSession, sendEditsDropped };
}
