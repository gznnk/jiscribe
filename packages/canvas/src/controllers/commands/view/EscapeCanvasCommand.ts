import { isSelectionClearable } from "../../selection/writers/clearAllSelection";
import { isDrawingPath } from "../../utils/uiState/isDrawingPath";
import type { ExecutableCommand } from "../CommandTypes";
import { LeaveCanvasCommand } from "./LeaveCanvasCommand";

/**
 * The last step of Escape inside a `canvas` object: leaves it once nothing
 * inside claims the key, so Escape steps out from the editor to the part, the
 * object and then the canvas. A command apart from LeaveCanvasCommand, which has
 * to stay available with something selected, where this key is
 * EscapeSelectionCommand's.
 *
 * Escape does nothing to an open context menu, so this does not throw the person
 * out from under one either.
 */
export const EscapeCanvasCommand: ExecutableCommand = {
	id: "escapeCanvas",
	label: LeaveCanvasCommand.label,
	category: LeaveCanvasCommand.category,
	shortcuts: {
		default: [{ code: "Escape" }],
	},

	canExecute: (state) =>
		state.enteredCanvas !== null &&
		!isSelectionClearable(state) &&
		!isDrawingPath(state) &&
		state.mode.kind !== "textEdit" &&
		state.activeModal === null &&
		state.contextMenuPosition === null,

	execute: LeaveCanvasCommand.execute,
};
