import { dropDocCache } from "../../history/readCachedSnapshotDoc";
import {
	canNavigateHistory,
	canOfferHistoryNavigation,
	restoreHistorySnapshot,
} from "../../history/restoreHistorySnapshot";
import type { ExecutableCommand } from "../CommandTypes";

/**
 * Redo command.
 * Shortcut: Ctrl/Cmd+Shift+Z or Ctrl/Cmd+Y
 * Restores the next state from history.
 */
export const RedoCommand: ExecutableCommand = {
	id: "redo",
	label: { en: "Redo", ja: "やり直し" },
	category: "edit",

	shortcuts: {
		mac: [
			{ code: "KeyZ", meta: true, shift: true },
			{ code: "KeyY", meta: true },
		],
		win: [
			{ code: "KeyZ", ctrl: true, shift: true },
			{ code: "KeyY", ctrl: true },
		],
		default: [
			{ code: "KeyZ", ctrl: true, shift: true },
			{ code: "KeyY", ctrl: true },
		],
	},

	canExecute: (state) =>
		canOfferHistoryNavigation(state) && state.history.future.length > 0,

	execute: (state, registries) => {
		const { past, present, future } = state.history;
		// The drag guard lives here rather than in canExecute (see canNavigateHistory).
		if (future.length === 0 || !canNavigateHistory(state)) {
			return state;
		}
		// The history is the file's, which one document cannot move alone.
		if (state.isOpenedCanvas) {
			return { ...state, crossDocumentRequest: { kind: "redo" } };
		}

		return restoreHistorySnapshot(
			state,
			{
				past: [...past, dropDocCache(present)],
				present: future[0],
				future: future.slice(1),
			},
			registries,
		);
	},
};
