import type { CanvasDoc } from "@jiscribe/doc";

import type { Viewport } from "../../rendering/Viewport";
import type { CanvasState } from "../../states/canvas/CanvasState";
import type { CanvasControllerState, DocSnapshot } from "../CanvasTypes";
import type { EmbeddedCanvasContentCache } from "../hooks/utils/createEmbeddedCanvasContentCache";
import type {
	CanvasAction,
	RemeasureTextAction,
} from "../reducer/CanvasActions";

/** One `canvas` object opened on the way to the one on screen, that one included. */
export type OpenedCanvasStep = {
	canvasId: string;
	/**
	 * Where its own screen was left when a canvas in it was opened, for coming back to
	 * it; null for the one on screen, whose camera is `OpenedCanvas.state.viewport`.
	 */
	viewport: Viewport | null;
};

/**
 * A `canvas` object opened on a screen of its own, over the main one's: its document
 * edited as a whole canvas, with a camera, a selection and a mode apart from the
 * main document's. The canvases around it are kept as the way back only: their
 * documents are read out of the main one, which holds every edit.
 */
export type OpenedCanvas = {
	/**
	 * The `canvas` objects opened one in another, the main document's first. The last
	 * is the one on screen, whose document this is; never empty.
	 */
	path: readonly OpenedCanvasStep[];
	/** `CanvasDocumentsState.openCount` at this opening, which tells it from any other. */
	openKey: number;
	/**
	 * The state of the opened document. Its `history` is always the main one's, the
	 * same reference: there is one history, the file's.
	 */
	state: CanvasControllerState;
	/**
	 * The opened document as last agreed with the frame: resolved, it is the frame's
	 * `doc`, the same object. What `state.history.present` would be, had the opened
	 * document a history of its own.
	 */
	committed: DocSnapshot;
};

/** Everything one `<Canvas>` holds: the main document, and the one opened over it. */
export type CanvasDocumentsState = {
	/**
	 * The main document. Its `history` is the only one, edits made in an opened
	 * canvas included, and what it holds is what is saved.
	 */
	main: CanvasControllerState;
	/** The canvas object opened; null while the main document is on screen. */
	opened: OpenedCanvas | null;
	/**
	 * How many times a canvas object came on screen, this one included and coming back
	 * to one around it counted as well; never goes down.
	 */
	openCount: number;
	/**
	 * How many undos and redos were handed to the host from the opened canvas and not
	 * answered with a document yet. A host owning the history (VSCode) answers each
	 * with one document, and has nothing to answer at the end of its history: the
	 * count goes back to 0 once the person does something else, so an unrelated
	 * document coming later is not taken for the answer. 0 while nothing is opened.
	 */
	awaitedHostHistoryCount: number;
};

/**
 * What canvasDocumentsReducer takes.
 *
 * - `MAIN`: an action on the main document, from its screen or the host
 * - `OPENED`: an action on the opened one. `openKey` is the one of the screen it
 *   comes from; an action a closed screen left behind (a timer, a frame) names
 *   another and is dropped
 * - `REMEASURE_TEXT`: fonts arrived, which concerns both
 * - `HOST_HISTORY_REQUESTED`: an undo or a redo was handed to the host
 */
export type CanvasDocumentsAction =
	| { type: "MAIN"; action: CanvasAction }
	| { type: "OPENED"; openKey: number; action: CanvasAction }
	| RemeasureTextAction
	| { type: "HOST_HISTORY_REQUESTED" };

/** Gives an embedded document mapped with the canvas's own object types. */
export type EmbeddedCanvasStateReader = (doc: CanvasDoc) => CanvasState;

/** The embedded documents as mapped so far, and the way to hand in one mapped already. */
export type EmbeddedCanvasStateCache = Pick<
	EmbeddedCanvasContentCache,
	"readState" | "adoptState"
>;
