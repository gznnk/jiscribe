import { isSelectionClearable } from "../../selection/writers/clearAllSelection";
import { isDrawingPath } from "../../utils/uiState/isDrawingPath";
import { isPreviewing } from "../../utils/uiState/previewState";
import type { ExecutableCommand } from "../CommandTypes";
import { LeaveCanvasCommand } from "./LeaveCanvasCommand";

/**
 * The last step of Escape in an opened `canvas` object: goes back once nothing in
 * it claims the key, so Escape steps out from the editor to the part, the object
 * and then the canvas. A command apart from LeaveCanvasCommand, which has to stay
 * available with something selected, where this key is EscapeSelectionCommand's.
 *
 * Escape does nothing to an open context menu or to a press being held, so this
 * does not throw the person out from under either.
 */
export const EscapeCanvasCommand: ExecutableCommand = {
	id: "escapeCanvas",
	label: LeaveCanvasCommand.label,
	category: LeaveCanvasCommand.category,
	shortcuts: {
		default: [{ code: "Escape" }],
	},

	canExecute: (state, registries) =>
		LeaveCanvasCommand.canExecute(state, registries) &&
		!isSelectionClearable(state) &&
		!isDrawingPath(state) &&
		!isPreviewing(state) &&
		state.mode.kind !== "textEdit" &&
		state.drag === null &&
		!state.isPressHeld &&
		state.activeModal === null &&
		state.contextMenuPosition === null,

	execute: LeaveCanvasCommand.execute,
};
