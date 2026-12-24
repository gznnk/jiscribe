import { canOpenNestedCanvas } from "../../utils/canOpenNestedCanvas";
import type { ExecutableCommand } from "../CommandTypes";

/**
 * Opens the selected `canvas` object: its document alone, on a screen over the
 * file's (`fileRequest`, carried out by canvasFileReducer), as a double-click on
 * the object does. A canvas that does not register it has no way in at all: the
 * double-click looks the command up by its id (ObjectEventHandler), and so does
 * the selection menu's button (OpenCanvasMenu).
 *
 * Stands down under a modal and an open context menu: a modal is rendered inside
 * the element the keydown listener is on, so Enter on one of its buttons reaches
 * the commands.
 */
export const EnterCanvasCommand: ExecutableCommand = {
	id: "enterCanvas",
	label: { en: "Open Canvas", ja: "キャンバスを開く" },
	// Not "view": a view command also runs while a press is held or a drag is under
	// way, whose rest would land on the screen being left.
	category: "edit",
	shortcuts: {
		default: [{ code: "Enter" }],
	},

	canExecute: (state) =>
		state.selection.objectIds.length === 1 &&
		canOpenNestedCanvas(state, state.selection.objectIds[0]) &&
		state.activeModal === null &&
		state.contextMenuPosition === null,

	execute: (state) => ({
		...state,
		fileRequest: { kind: "openCanvas", frameId: state.selection.objectIds[0] },
	}),
};
