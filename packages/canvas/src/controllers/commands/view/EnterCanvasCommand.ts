import { canEnterCanvas } from "../../utils/enteredCanvas/canEnterCanvas";
import type { ExecutableCommand } from "../CommandTypes";

/**
 * Asks to edit the document of the selected `canvas` object in place
 * (`pendingScopeChange`, carried out by the reducer), as a double-click on the
 * object does. A canvas that does not register it has no way in at all: the
 * double-click asks for the command by its id (ObjectEventHandler).
 *
 * Stands down under a modal and an open context menu: a modal is rendered inside
 * the element the keydown listener is on, so Enter on one of its buttons reaches
 * the commands.
 */
export const EnterCanvasCommand: ExecutableCommand = {
	id: "enterCanvas",
	label: { en: "Edit Canvas Contents", ja: "キャンバスの中を編集" },
	// Not "view": a view command also runs while a press is held or a drag is
	// under way, and the recognizer would go on with a target of the other document.
	category: "edit",
	shortcuts: {
		default: [{ code: "Enter" }],
	},

	canExecute: (state) =>
		state.selection.objectIds.length === 1 &&
		canEnterCanvas(state, state.selection.objectIds[0]) &&
		state.activeModal === null &&
		state.contextMenuPosition === null,

	execute: (state) => ({
		...state,
		pendingScopeChange: {
			kind: "enter",
			frameId: state.selection.objectIds[0],
		},
	}),
};
