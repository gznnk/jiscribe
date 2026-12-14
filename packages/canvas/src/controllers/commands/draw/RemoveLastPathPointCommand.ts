import { readDrawPath } from "../../utils/uiState/readDrawPath";
import type { ExecutableCommand } from "../CommandTypes";

/**
 * Takes back the last vertex of the polyline or polygon being placed one vertex
 * at a time. Taking back the only one closes the path and leaves the tool
 * armed, as before the first click. Takes Backspace, Delete and Ctrl/Cmd+Z only
 * while a path is open, when delete and undo stand down.
 */
export const RemoveLastPathPointCommand: ExecutableCommand = {
	id: "removeLastPathPoint",
	label: { en: "Remove Last Point", ja: "直前の頂点を取り消す" },
	category: "edit",
	shortcuts: {
		mac: [
			{ code: "Backspace" },
			{ code: "Delete" },
			{ code: "KeyZ", meta: true },
		],
		win: [
			{ code: "Backspace" },
			{ code: "Delete" },
			{ code: "KeyZ", ctrl: true },
		],
		default: [
			{ code: "Backspace" },
			{ code: "Delete" },
			{ code: "KeyZ", ctrl: true },
		],
	},

	canExecute: (state) => readDrawPath(state) !== null,

	execute: (state) => {
		const { mode } = state;
		if (mode.kind !== "draw" || mode.path === undefined) {
			return state;
		}
		const points = mode.path.points.slice(0, -1);
		return {
			...state,
			mode:
				points.length === 0
					? { kind: "draw", preset: mode.preset }
					: { ...mode, path: { ...mode.path, points } },
			// The rubber band starts at the vertex just taken back; the next pointer
			// move draws it again from the new last one.
			pathPreview: null,
		};
	},
};
