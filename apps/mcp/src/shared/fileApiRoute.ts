// The HTTP routes the canvas host and the viewer share: the endpoint a person's
// edits are written back through (PUT), the images an object points at are read out
// of (GET), and the one the viewer picks this host's session token up from.
//
// The doc itself never travels this way — it goes over the WebSocket
// (./canvasHostProtocol). This route exists because the files an image shape's
// `src` names are on disk only.

/** The endpoint's pathname, on both the host's router and the viewer's fetch */
export const FILE_API_PATHNAME = "/api/file";

/**
 * The query parameter naming the file, `/`-separated and workspace-relative
 * (relative to a drawn image's directory under FILE_API_DRAW_GRANT_PARAM). A
 * path leading outside that directory is rejected by the host
 */
export const FILE_API_PATH_PARAM = "path";

/**
 * Where the viewer reads this host's session token from, answered as a
 * SessionApiResponse (./hostActionsRoute): the token, and the actions the host's
 * owner offers. Nothing but the Host check guards it: no CORS header is ever
 * sent, so a page on another origin can call it and never read the answer
 */
export const SESSION_API_PATHNAME = "/api/session";

/**
 * The header a write carries its session token in. Written in the canonical case
 * for the viewer to send; Node lowercases what it receives, so the host looks it up
 * accordingly
 */
export const SESSION_TOKEN_HEADER = "X-Jiscribe-Token";

/**
 * The header a write carries the revision of the text it is replacing in: the one
 * the host last gave for that file (openCanvas / docChanged). A write naming any
 * other revision is refused rather than landing on top of what arrived in between.
 * Written in the canonical case for the viewer to send; Node lowercases what it
 * receives, so the host looks it up accordingly
 */
export const REVISION_HEADER = "If-Match";

/**
 * The query parameter the session token goes on the WebSocket URL as. A header is
 * not an option there: the browser's WebSocket lets nothing but the URL through
 */
export const SESSION_TOKEN_QUERY_PARAM = "token";

/**
 * The query parameter a read for a document being drawn into an image carries:
 * the grant the host handed out with that draw (DrawDocOp's `imageGrant`). The
 * path is then relative to the drawn image's own directory rather than to the
 * workspace, and an unknown or expired grant is answered 404. Only the read
 * takes it
 */
export const FILE_API_DRAW_GRANT_PARAM = "draw";

/**
 * Builds the URL the viewer fetches one image file through.
 *
 * @param relPath Path relative to the workspace root, or to the drawn image's
 *   directory when `drawGrant` is given; `/`-separated and unencoded
 *   (percent-encoding is applied here)
 * @param drawGrant The grant of the draw the file is read for; omitted for a
 *   read from the workspace
 * @returns An origin-relative URL, since the host serves the viewer itself
 */
export const buildFileApiUrl = (relPath: string, drawGrant?: string): string =>
	`${FILE_API_PATHNAME}?${FILE_API_PATH_PARAM}=${encodeURIComponent(relPath)}${drawGrant === undefined ? "" : `&${FILE_API_DRAW_GRANT_PARAM}=${encodeURIComponent(drawGrant)}`}`;

/**
 * The status a write gets when the file no longer holds the revision it names.
 * The viewer branches on it (the newer text follows as a frame), so both sides
 * spell it out, as they do the two below
 */
export const REVISION_MISMATCH_STATUS = 412;

/**
 * The status a write gets when it carries a session token other than this host's:
 * the document it was made on came from a host that is gone
 */
export const INVALID_SESSION_STATUS = 401;

/**
 * The status a write gets when it names a file other than the one on display: the
 * host has moved on from the document it was made on
 */
export const NOT_ON_DISPLAY_STATUS = 409;

/**
 * The status a write gets when the file on display is a .jis.png / .jis.svg and
 * the write could not be made into one: the image could not be drawn, or the
 * image on disk carries no document to hold the revision against, or has come to
 * carry a page document. Not a 5xx, so the viewer does not send the same write
 * again on its own and shows the reason in its error bar (isTransientWriteStatus
 * in ../viewer/files); its next edit is sent as a new write
 */
export const IMAGE_NOT_WRITTEN_STATUS = 424;

/**
 * The most a write may carry, and the most one WebSocket frame may weigh. A canvas
 * is text and a capture a base64 PNG; neither comes near this, and what the cap
 * stops is a request buffered in full before anyone looks at it. An export_image
 * file can come near it, so the viewer refuses to send one that would not fit
 * (see ../viewer/exportCanvasImage)
 */
export const MAX_WRITE_BODY_BYTES = 16 * 1024 * 1024;
