// The socket the page is attached to the canvas host by, held together with the
// session token it was opened with (./useCanvasHostSocket).

import type { DocIdentity } from "./ownEcho";

/** The socket up now and the session token it was opened with, held as one */
export type HostConnection = {
	/** The socket, as far as the page uses it: its state, sending and closing */
	socket: Pick<WebSocket, "readyState" | "send" | "close">;
	/** The token of the host the socket was opened to (from /api/session) */
	sessionToken: string;
};

/**
 * Whether a frame about a document may go out on the connection: the socket is
 * open, and to the very host the document came from. A page that has moved to
 * another host (another workspace) may hold a file of the same name there, so
 * the relPath alone would land it on the wrong file.
 *
 * @param connection The connection up now; null while there is none
 * @param identity The document the frame is about, its session token naming
 *   the host it came from
 */
export const isConnectedToDocHost = (
	connection: HostConnection | null,
	identity: DocIdentity,
): boolean =>
	connection !== null &&
	connection.socket.readyState === WebSocket.OPEN &&
	connection.sessionToken === identity.sessionToken;
