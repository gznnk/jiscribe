import { isEmbeddedCanvasState } from "../../../states/objects/primitives/canvas/EmbeddedCanvasState";
import { canOpenCanvasScreen } from "../../utils/canOpenCanvasScreen";
import type { ExecutableCommand } from "../CommandTypes";

/**
 * Opens the selected `canvas` object: its document alone, on a screen over the
 * main document's (`crossDocumentRequest`, carried out by canvasDocumentsReducer), as a double-click on
 * the object does. A canvas that does not register it has no way in at all: the
 * double-click looks the command up by its id (requestOpenCanvas), and so does
 * the selection menu's button (OpenCanvasMenu).
 *
 * Stands down under a modal and an open context menu: a modal is rendered inside
 * the element the keydown listener is on, so Enter on one of its buttons reaches
 * the commands.
 */
export const OpenCanvasCommand: ExecutableCommand = {
	id: "openCanvas",
	label: { en: "Open Canvas", ja: "キャンバスを開く" },
	// Not "view": a view command also runs while a press is held or a drag is under
	// way, whose rest would land on the screen being left.
	category: "edit",
	shortcuts: {
		default: [{ code: "Enter" }],
	},

	canExecute: (state) =>
		state.selection.objectIds.length === 1 &&
		isEmbeddedCanvasState(state.objects[state.selection.objectIds[0]]) &&
		canOpenCanvasScreen(state) &&
		state.activeModal === null &&
		state.contextMenuPosition === null,

	execute: (state) => ({
		...state,
		crossDocumentRequest: {
			kind: "openCanvas",
			canvasId: state.selection.objectIds[0],
		},
	}),
};
