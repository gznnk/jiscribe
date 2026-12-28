import { HIGHLIGHT_PRESET_COLORS } from "../../style/highlightPresetColors";
import type { SelectionValue } from "../../style/SelectionValue";
import { applyStyleIntent } from "../../style/walk/applyStyleIntent";
import { readSelectionStyle } from "../../style/walk/readSelectionStyle";
import type { ExecutableCommand, PlatformKeyBindings } from "../CommandTypes";
import { matchesPlatformKeyBindings } from "../CommandUtils";

const TOGGLE_HIGHLIGHT_SHORTCUTS: PlatformKeyBindings = {
	mac: [{ code: "KeyH", shift: true, meta: true }],
	win: [{ code: "KeyH", shift: true, ctrl: true }],
	default: [{ code: "KeyH", shift: true, ctrl: true }],
};

/** Whether every character read carries a highlight, of whichever color. */
const isHighlightedThroughout = (
	highlight: SelectionValue<string | undefined>,
): boolean => {
	switch (highlight.kind) {
		case "none":
			return false;
		case "single":
			return highlight.value !== undefined;
		case "mixed":
			return highlight.values.every((color) => color !== undefined);
	}
};

/**
 * Takes the highlight off the text the selection reaches where all of it carries
 * one, the colors agreeing or not; otherwise highlights all of it in the color
 * last picked (`lastHighlightColor`), or the first preset while none has been.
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
		const highlight = readSelectionStyle(state, "highlight", registries);
		const styled = applyStyleIntent(
			state,
			{
				kind: "highlight",
				color: isHighlightedThroughout(highlight)
					? undefined
					: (state.lastHighlightColor ?? HIGHLIGHT_PRESET_COLORS[0].value),
			},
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
