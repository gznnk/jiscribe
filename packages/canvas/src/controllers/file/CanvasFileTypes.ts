import type { CanvasDoc } from "@jiscribe/doc";

import type { CanvasState } from "../../states/canvas/CanvasState";
import type { CanvasControllerState, DocSnapshot } from "../CanvasTypes";
import type {
	CanvasAction,
	RemeasureTextAction,
} from "../reducer/CanvasActions";

/**
 * A `canvas` object opened on a screen of its own, over the file's: its document
 * edited as a whole canvas, with a camera, a selection and a mode apart from the
 * file's own.
 */
export type OpenedCanvas = {
	/** The `canvas` object of the file's own document whose document this is. */
	frameId: string;
	/** `CanvasFileState.openCount` at this opening, which tells it from any other. */
	openKey: number;
	/**
	 * The state of the opened document. Its `history` is always the outer one's, the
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

/** Everything one `CanvasFile` holds: the file's own document, and the one opened over it. */
export type CanvasFileState = {
	/**
	 * The file's own document. Its `history` is the only one, edits made in an opened
	 * canvas included, and what it holds is what is saved.
	 */
	outer: CanvasControllerState;
	/** The canvas object opened; null while the file's own document is on screen. */
	opened: OpenedCanvas | null;
	/** How many times a canvas object was opened, this one included; never goes down. */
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
 * What canvasFileReducer takes.
 *
 * - `OUTER`: an action on the file's own document, from its screen or the host
 * - `OPENED`: an action on the opened one. `openKey` is the one of the screen it
 *   comes from; an action a closed screen left behind (a timer, a frame) names
 *   another and is dropped
 * - `REMEASURE_TEXT`: fonts arrived, which concerns both
 * - `HOST_HISTORY_REQUESTED`: an undo or a redo was handed to the host
 */
export type CanvasFileAction =
	| { type: "OUTER"; action: CanvasAction }
	| { type: "OPENED"; openKey: number; action: CanvasAction }
	| RemeasureTextAction
	| { type: "HOST_HISTORY_REQUESTED" };

/** Gives a nested document mapped with the canvas's own object types. */
export type NestedCanvasStateReader = (doc: CanvasDoc) => CanvasState;
