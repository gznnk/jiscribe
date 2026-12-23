import type { ExecutableCommand } from "../CommandTypes";
import { requestLeaveCanvas } from "./utils/requestLeaveCanvas";

/**
 * Puts the person outside the `canvas` object being edited, whatever is selected
 * or open inside it (requestLeaveCanvas). What the toolbar's back button runs;
 * without a shortcut, since Escape has the selection and the open tool to step out of
 * first (EscapeCanvasCommand).
 */
export const LeaveCanvasCommand: ExecutableCommand = {
	id: "leaveCanvas",
	label: { en: "Leave Canvas", ja: "キャンバスから出る" },
	// Not "view", for the reason EnterCanvasCommand gives.
	category: "edit",

	canExecute: (state) => state.enteredCanvas !== null,

	execute: requestLeaveCanvas,
};
