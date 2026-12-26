import { dropDocCache } from "../../history/readCachedSnapshotDoc";
import {
	canNavigateHistory,
	canOfferHistoryNavigation,
	restoreHistorySnapshot,
} from "../../history/restoreHistorySnapshot";
import type { ExecutableCommand } from "../CommandTypes";

/**
 * Undo command.
 * Shortcut: Ctrl/Cmd+Z
 * Restores the previous state from history.
 */
export const UndoCommand: ExecutableCommand = {
	id: "undo",
	label: { en: "Undo", ja: "元に戻す" },
	category: "edit",

	shortcuts: {
		mac: [{ code: "KeyZ", meta: true }],
		win: [{ code: "KeyZ", ctrl: true }],
		default: [{ code: "KeyZ", ctrl: true }],
	},

	canExecute: (state) =>
		canOfferHistoryNavigation(state) && state.history.past.length > 0,

	execute: (state, registries) => {
		const { past, present, future } = state.history;
		// The drag guard lives here rather than in canExecute (see canNavigateHistory).
		if (past.length === 0 || !canNavigateHistory(state)) {
			return state;
		}
		// The history is the file's, which one document cannot move alone.
		if (state.isOpenedCanvas) {
			return { ...state, crossDocumentRequest: { kind: "undo" } };
		}

		return restoreHistorySnapshot(
			state,
			{
				past: past.slice(0, -1),
				present: past[past.length - 1],
				future: [dropDocCache(present), ...future],
			},
			registries,
		);
	},
};
