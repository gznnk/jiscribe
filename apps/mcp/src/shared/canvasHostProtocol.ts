// The messages the canvas host (the MCP process) and the viewer (the browser)
// exchange over their single WebSocket.
//
// There are two kinds of thing to carry.
//
// 1. File synchronisation. The source of truth is the .jis in the workspace;
//    the AI rewrites it through the MCP tools, and a person fixes it in the viewer
//    and saves. A one-way notification is enough here, except for the flush before
//    the host moves to another file, which has to be waited on.
// 2. Operations that need a mounted canvas (capture, camera, selection,
//    measurement, and export_image's file export). The file holds no answer, so
//    there is nothing for it but to ask the viewer, which makes it a round trip
//    under a requestId. A document tool's drawing of an image carrying its
//    diagram rides the same round trip, asked of the drawer window alone.

import type { AiHandleOp } from "@jiscribe/ai-tools";
import type { TextSlotMeasurement } from "@jiscribe/canvas";

import {
	isCanvasMergeConflict,
	type CanvasMergeConflict,
	type DroppedCanvasEdits,
} from "./canvasMergeConflict";

/**
 * The query naming a viewer that nobody can see (the AI's eye). The host puts it
 * on the page URL it opens and the page puts it back on the WebSocket URL, so
 * both the page and the socket can be told apart from a window a person is
 * looking at. Written without the leading "?" so it reads as a search parameter
 */
export const HEADLESS_VIEWER_QUERY = "headless=1";

/**
 * The query naming the window that draws an image carrying its diagram for a
 * document tool, which is not a viewer: it is asked to draw and nothing else,
 * and is sent no file (see the host's viewerRegistry). It is launched headless,
 * so its URL carries {@link HEADLESS_VIEWER_QUERY} as well, and the page puts
 * both back on the WebSocket URL. The host reads this one first, or the window
 * would register as a headless viewer. Written without the leading "?"
 */
export const DRAWER_VIEWER_QUERY = "drawer=1";

/** Whether a query string holds one `name=value` pair, with or without its `?` */
const hasSearchPair = (search: string, pair: string): boolean =>
	search.replace(/^\?/, "").split("&").includes(pair);

/**
 * Whether a URL's query marks a headless viewer. Read the same way on the page
 * and on the upgrade request, so the two cannot disagree over a window.
 *
 * @param search The query string, with or without its leading `?`
 */
export const isHeadlessViewerSearch = (search: string): boolean =>
	hasSearchPair(search, HEADLESS_VIEWER_QUERY);

/**
 * Whether a URL's query marks the drawer window ({@link DRAWER_VIEWER_QUERY}).
 * Read the same way on the page and on the upgrade request.
 *
 * @param search The query string, with or without its leading `?`
 */
export const isDrawerViewerSearch = (search: string): boolean =>
	hasSearchPair(search, DRAWER_VIEWER_QUERY);

/**
 * How long the viewer holds a handleOpRequest for the revision it names to be
 * drawn before it answers with an error. What holds it up is a person's gesture,
 * which the file waits behind. A host asking with a timeout of its own has to
 * leave room past this for the op itself: the 15 s default does, and
 * diagnose_canvas's measurements add a margin of their own
 * (DIAGNOSE_MEASURE_TIMEOUT_MS in server.ts)
 */
export const DRAWN_REVISION_WAIT_MS = 5_000;

/**
 * The longest edge (px) of a PNG export_image writes; the viewer scales a larger
 * one down to it, and the tool's description names it
 */
export const MAX_EXPORT_PIXEL_SIZE = 8192;

/**
 * The most conflicts an editsDropped frame may name. The viewer sends `"all"` in
 * place of a longer list, and the host refuses a frame naming more
 */
export const MAX_DROPPED_EDITS = 500;

/** The longest id or field key an editsDropped frame may name, in characters */
const MAX_DROPPED_EDIT_NAME_CHARS = 1_000;

/**
 * export_image's request: the canvas drawn to an image for a file. It is this
 * server's own, so it rides the handleOp round trip without being an AiHandleOp
 */
export type ExportImageOp = {
	kind: "exportImage";
	/**
	 * The objects whose extent is exported, with the document's margin around
	 * what they draw; omitted exports the whole drawing
	 */
	ids?: readonly string[];
	/** Whether only the objects ids names are drawn (capture_canvas's isolate); only with ids */
	isolate?: boolean;
} & (
	| {
			format: "png";
			/** Pixels per world unit, before the cap on the long edge */
			scale: number;
	  }
	| { format: "svg" }
);

/**
 * A document tool's request to have a document drawn as the image it is written
 * into, asked of the drawer window only. It is this server's own, like
 * ExportImageOp, and the drawing is answered in `exportedImageBase64` with the
 * document embedded. It has nothing to do with the file on display: no
 * `expectedRevision` goes with it, and the canvas on screen is not touched
 */
export type DrawDocOp = {
	kind: "drawDoc";
	/** The document to draw, as JSON text; the page parses it itself */
	docText: string;
	/**
	 * Margin in world px around the content; omitted, the document's own
	 * `view.padding` frames it
	 */
	margin?: number;
	/** Whether the background is left unpainted */
	transparentBackground: boolean;
	/**
	 * What the page's image reads carry for the host to read them out of the
	 * drawn image's own directory (FILE_API_DRAW_GRANT_PARAM in
	 * ./fileApiRoute); valid only while this draw is in the air
	 */
	imageGrant: string;
} & (
	| {
			format: "png";
			/** Pixels per world unit */
			scale: number;
	  }
	| { format: "svg" }
);

/** What a handleOpRequest can ask the viewer to run */
export type ViewerOp = AiHandleOp | ExportImageOp | DrawDocOp;

/** Server to viewer */
export type CanvasHostServerMessage =
	// Arrives right after connecting, and whenever the file to open changes
	| {
			type: "openCanvas";
			relPath: string;
			docText: string;
			/** The revision of docText, to be sent back on the write that replaces it */
			revision: string;
			/**
			 * Whether the file on display is shown view-only, as the last open_canvas
			 * asked. Always sent by this host; a host from before it leaves it out,
			 * which the viewer reads as false
			 */
			viewOnly?: boolean;
	  }
	// The open file was rewritten from outside (an AI tool, another editor)
	| {
			type: "docChanged";
			relPath: string;
			docText: string;
			/** The revision of docText, to be sent back on the write that replaces it */
			revision: string;
			/**
			 * Whether the file on display is shown view-only, as the last open_canvas
			 * asked. Always sent by this host; a host from before it leaves it out,
			 * which the viewer reads as false
			 */
			viewOnly?: boolean;
	  }
	// The file cannot be read, is broken, or is an image carrying a page document.
	// The viewer only shows the message
	| {
			type: "docError";
			relPath: string;
			message: string;
			/**
			 * Whether the file on display is shown view-only, as the last open_canvas
			 * asked. Always sent by this host; a host from before it leaves it out,
			 * which the viewer reads as false
			 */
			viewOnly?: boolean;
	  }
	// A query about the drawn result, to be answered with the requestId attached
	| {
			type: "handleOpRequest";
			requestId: string;
			op: ViewerOp;
			/**
			 * The revision of the last doc frame the host sent, which the window is to
			 * have drawn before it runs the op. Left out when the host has no file text
			 * to name (none on display). A window too old to know the field answers
			 * at once, against whatever it is drawing
			 */
			expectedRevision?: string;
	  }
	// A request to write out the edits still sitting on the save debounce, answered
	// with "flushed" once they are on disk. The host sends it before it moves to
	// another file, since the file API takes a write only for the file on display
	| { type: "flushEdits"; requestId: string }
	// A request to close the window. Whether it closed shows in the connection being
	// cut, so there is no reply to this one
	| { type: "closeViewer" };

// A person's save is not in here: it goes through the file API (PUT), which is
// where the host learns of it and where the revision it carries is checked.

/** Viewer to server */
export type CanvasHostClientMessage =
	// The answer to a flushEdits: the buffered edits are written out, or the write
	// failed and the viewer is showing why. Either way the host waits no longer
	| { type: "flushed"; requestId: string }
	// The answer to a handleOpRequest. With ok=false, text is the failure reason as
	// it goes to the AI
	| {
			type: "handleOpResult";
			requestId: string;
			ok: boolean;
			text: string;
			/** The PNG (base64, no data-URL prefix), present only for capture_canvas */
			imagePngBase64?: string;
			/**
			 * The exported file's bytes (base64), present only for a successful
			 * exportImage or drawDoc; the format is the one the request named
			 */
			exportedImageBase64?: string;
			/**
			 * The numbers behind a successful measureText's text, which
			 * diagnose_canvas turns into a finding. A tab too old to send it leaves it
			 * out
			 */
			textMeasurement?: TextSlotMeasurement;
	  }
	// A person's edits a merge dropped on the file named, the file having changed
	// the same things another way. Sent once per merge that dropped any; nothing
	// is sent back
	| {
			type: "editsDropped";
			relPath: string;
			dropped: DroppedCanvasEdits;
	  };

const isRecord = (value: unknown): value is Record<string, unknown> =>
	typeof value === "object" && value !== null;

const isOptionalBoolean = (value: unknown): value is boolean | undefined =>
	value === undefined || typeof value === "boolean";

const isFiniteNumber = (value: unknown): value is number =>
	typeof value === "number" && Number.isFinite(value);

/** Whether a value is a width and height, both finite numbers */
const isFiniteSize = (value: unknown): boolean =>
	isRecord(value) &&
	isFiniteNumber(value.width) &&
	isFiniteNumber(value.height);

/**
 * Whether a value has the shape of a TextSlotMeasurement, field by field. It
 * arrives over the network and its numbers are written into a diagnosis, so a
 * NaN or a string in their place is refused rather than passed on
 */
const isTextSlotMeasurement = (value: unknown): boolean =>
	isRecord(value) &&
	typeof value.textSlotId === "string" &&
	isRecord(value.bounds) &&
	isFiniteNumber(value.bounds.x) &&
	isFiniteNumber(value.bounds.y) &&
	isFiniteSize(value.bounds) &&
	isFiniteSize(value.textSize) &&
	isFiniteSize(value.regionSize) &&
	(value.lineCount === null || isFiniteNumber(value.lineCount)) &&
	typeof value.isOverflowing === "boolean";

/** The ids and the field key a conflict names; none for the top level's order */
const readConflictNames = (conflict: CanvasMergeConflict): string[] =>
	(conflict.kind === "field"
		? [conflict.key, conflict.canvasId]
		: [conflict.id]
	).filter((name) => typeof name === "string");

/**
 * Whether an editsDropped frame's `dropped` is `"all"`, or 1 to MAX_DROPPED_EDITS
 * conflicts each naming at most MAX_DROPPED_EDIT_NAME_CHARS characters
 */
const isDroppedCanvasEdits = (value: unknown): value is DroppedCanvasEdits => {
	if (value === "all") {
		return true;
	}
	return (
		Array.isArray(value) &&
		value.length >= 1 &&
		value.length <= MAX_DROPPED_EDITS &&
		value.every(
			(element) =>
				isCanvasMergeConflict(element) &&
				readConflictNames(element).every(
					(name) => name.length <= MAX_DROPPED_EDIT_NAME_CHARS,
				),
		)
	);
};

/**
 * Checks whether a received frame has the shape of a message from the viewer. The
 * input comes over the network, so for each type the required properties are checked
 * for presence and type.
 *
 * @param value A frame that has already been through JSON.parse; the caller is to
 *   throw away anything that failed to parse
 */
export function isCanvasHostClientMessage(
	value: unknown,
): value is CanvasHostClientMessage {
	if (!isRecord(value)) {
		return false;
	}
	switch (value.type) {
		case "flushed":
			return typeof value.requestId === "string";
		case "handleOpResult":
			return (
				typeof value.requestId === "string" &&
				typeof value.ok === "boolean" &&
				typeof value.text === "string" &&
				(value.imagePngBase64 === undefined ||
					typeof value.imagePngBase64 === "string") &&
				(value.exportedImageBase64 === undefined ||
					typeof value.exportedImageBase64 === "string") &&
				(value.textMeasurement === undefined ||
					isTextSlotMeasurement(value.textMeasurement))
			);
		case "editsDropped":
			return (
				typeof value.relPath === "string" && isDroppedCanvasEdits(value.dropped)
			);
		default:
			return false;
	}
}

/**
 * Checks whether a received frame has the shape of a message from the canvas
 * host. The mirror image of isCanvasHostClientMessage, for the page.
 *
 * @param value A frame that has already been through JSON.parse; anything that
 *   failed to parse is the caller's to throw away. A doc frame without the
 *   revision the next write has to quote is rejected along with the malformed
 *   ones, since writing back without it is refused by the host anyway. A doc
 *   frame without `viewOnly` is let through (a host from before it sends none),
 *   and one whose `viewOnly` is not a boolean is rejected
 */
export function isCanvasHostServerMessage(
	value: unknown,
): value is CanvasHostServerMessage {
	if (!isRecord(value)) {
		return false;
	}
	switch (value.type) {
		case "openCanvas":
		case "docChanged":
			return (
				typeof value.relPath === "string" &&
				typeof value.docText === "string" &&
				typeof value.revision === "string" &&
				isOptionalBoolean(value.viewOnly)
			);
		case "docError":
			return (
				typeof value.relPath === "string" &&
				typeof value.message === "string" &&
				isOptionalBoolean(value.viewOnly)
			);
		case "handleOpRequest":
			return (
				typeof value.requestId === "string" &&
				typeof value.op === "object" &&
				value.op !== null &&
				(value.expectedRevision === undefined ||
					typeof value.expectedRevision === "string")
			);
		case "flushEdits":
			return typeof value.requestId === "string";
		case "closeViewer":
			return true;
		default:
			return false;
	}
}
