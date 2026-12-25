import { toggleHighlightIntent } from "../../style/toggleHighlightIntent";
import { applyStyleIntent } from "../../style/walk/applyStyleIntent";
import { readSelectionStyle } from "../../style/walk/readSelectionStyle";
import type { ExecutableCommand, PlatformKeyBindings } from "../CommandTypes";
import { matchesPlatformKeyBindings } from "../CommandUtils";

const TOGGLE_HIGHLIGHT_SHORTCUTS: PlatformKeyBindings = {
	mac: [{ code: "KeyH", shift: true, meta: true }],
	win: [{ code: "KeyH", shift: true, ctrl: true }],
	default: [{ code: "KeyH", shift: true, ctrl: true }],
};

/**
 * Turns the highlight of the text the selection reaches on or off
 * (toggleHighlightIntent), on in the color last picked (`lastHighlightColor`).
 * What it reaches is what the text format commands reach
 * (ToggleTextFormatCommands).
 */
export const ToggleHighlightCommand: ExecutableCommand = {
	id: "toggleHighlight",
	label: { en: "Highlight", ja: "ハイライト" },
	category: "edit",
	shortcuts: TOGGLE_HIGHLIGHT_SHORTCUTS,

	canExecute: (state, registries) =>
		readSelectionStyle(state, "highlight", registries).kind !== "none",

	execute: (state, registries) => {
		const styled = applyStyleIntent(
			state,
			toggleHighlightIntent(
				readSelectionStyle(state, "highlight", registries),
				state.lastHighlightColor,
			),
			registries,
		);
		if (styled === state) {
			return state;
		}
		return { ...styled, commitVersion: state.commitVersion + 1 };
	},
};

/**
 * Whether a keystroke is the highlight command's, for the text editor, whose
 * keystrokes never reach the canvas's shortcut handling (useKeyboardShortcuts
 * skips an editable target).
 *
 * @param event - The keydown, as the editor's surface received it
 * @returns True for Cmd+Shift+H on a Mac and Ctrl+Shift+H elsewhere (getPlatform)
 */
export const isToggleHighlightShortcut = (
	event: Pick<
		KeyboardEvent,
		"code" | "key" | "ctrlKey" | "shiftKey" | "altKey" | "metaKey"
	>,
): boolean => matchesPlatformKeyBindings(TOGGLE_HIGHLIGHT_SHORTCUTS, event);
