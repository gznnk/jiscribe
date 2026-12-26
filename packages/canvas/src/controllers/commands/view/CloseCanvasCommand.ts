import type { ExecutableCommand } from "../CommandTypes";
import { closeOpenEdits } from "./utils/closeOpenEdits";

/**
 * Goes back from an opened `canvas` object to the document it is in
 * (`crossDocumentRequest`, carried out by canvasDocumentsReducer), whatever is selected or open
 * in it: a text being edited is committed first (closeOpenEdits). What the
 * toolbar's back button runs; without a shortcut, since Escape has the selection
 * and the open tool to step out of first (EscapeCanvasCommand).
 */
export const CloseCanvasCommand: ExecutableCommand = {
	id: "closeCanvas",
	label: { en: "Leave Canvas", ja: "キャンバスから戻る" },
	// Runs in preview too: the way back edits nothing.
	category: "view",

	canExecute: (state) =>
		state.isOpenedCanvas && state.pendingBusyCommandId === null,

	execute: (state, registries) => ({
		...closeOpenEdits(state, registries),
		crossDocumentRequest: { kind: "closeCanvas" },
	}),
};
