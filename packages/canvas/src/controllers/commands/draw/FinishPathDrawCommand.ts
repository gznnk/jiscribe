import { finishPathDraw } from "../../utils/finishPathDraw";
import { isDrawingPath } from "../../utils/uiState/isDrawingPath";
import type { ExecutableCommand } from "../CommandTypes";

/**
 * Finishes the polyline or polygon being placed one vertex at a time, as a
 * double click does (finishPathDraw): places it, or nothing when it is short of
 * vertices, and disarms the tool. Takes Escape and Enter only while a path is
 * open, when the commands holding them otherwise stand down
 * (docs/05-command-system.md, "Keys while a path is open").
 */
export const FinishPathDrawCommand: ExecutableCommand = {
	id: "finishPathDraw",
	label: { en: "Finish Drawing", ja: "描画を確定" },
	category: "edit",
	shortcuts: {
		default: [{ code: "Enter" }, { code: "Escape" }],
	},

	canExecute: isDrawingPath,

	execute: finishPathDraw,
};
