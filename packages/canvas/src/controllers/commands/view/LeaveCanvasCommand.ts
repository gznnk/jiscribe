import type { ExecutableCommand } from "../CommandTypes";
import { closeOpenEdits } from "./utils/closeOpenEdits";

/**
 * Goes back from an opened `canvas` object to the file's own document
 * (`fileRequest`, carried out by canvasFileReducer), whatever is selected or open
 * in it: a text being edited is committed first (closeOpenEdits). What the
 * toolbar's back button runs; without a shortcut, since Escape has the selection
 * and the open tool to step out of first (EscapeCanvasCommand).
 */
export const LeaveCanvasCommand: ExecutableCommand = {
	id: "leaveCanvas",
	label: { en: "Leave Canvas", ja: "キャンバスから戻る" },
	// Runs in preview too: the way back edits nothing.
	category: "view",

	canExecute: (state) =>
		state.isNestedCanvas && state.pendingBusyCommandId === null,

	execute: (state, registries) => ({
		...closeOpenEdits(state, registries),
		fileRequest: { kind: "leaveCanvas" },
	}),
};
