import { toggleTextFormatCommandId } from "../../../commands/text/ToggleTextFormatCommands";
import { commandAction } from "../../../gestures/handlers/menu/utils/menuActions";
import type { TextFormat } from "../../../style/TextFormat";
import {
	isTextFormatOn,
	textFormatStyleIntentKind,
} from "../../../style/TextFormat";
import { useSelectionStyle } from "../SelectionStyleReaderContext";

/** One format's button, as a surface draws it. */
type TextFormatToggle = {
	/** Whether the selected text is drawn with the format, so the button reads lit. */
	isActive: boolean;
	/**
	 * Whether anything the selection reaches answers for the format's intent (its
	 * reading is not `none`): false for a format the selected text takes no field
	 * for, such as italic on a body in a source language, or has no character to
	 * mark with (inline code), whose button a surface leaves out.
	 */
	isAnswered: boolean;
	/** The action the press writes: the format's command, which decides the value to land on itself. */
	action: string;
};

/** The buttons by format; the surfaces decide the order and the look. */
type TextFormatToggles = Record<TextFormat, TextFormatToggle>;

/** One format's button: lit by the intent it is read through, pressing its command. */
const useTextFormatToggle = (format: TextFormat): TextFormatToggle => {
	const selectionValue = useSelectionStyle(textFormatStyleIntentKind(format));
	return {
		isActive: isTextFormatOn(format, selectionValue),
		isAnswered: selectionValue.kind !== "none",
		action: commandAction(toggleTextFormatCommandId(format)),
	};
};

/**
 * The text formats for the selected text: what each one reads as, and what its
 * press runs. The one place they are decided,
 * so the ObjectMenu's Bold toggle (TextFormatMenu) and the sidebar's Style row
 * (TextFormatItem) cannot disagree about what is lit or what a press does.
 *
 * A press runs the format's command (ToggleTextFormatCommands) — the one the
 * keyboard runs too — and the button lights by the same reading the command
 * flips from (isTextFormatOn). Mixing is read per format, so a selection that
 * disagrees only about the weight still lights italic where it agrees on it, and
 * one disagreeing only about the strikethrough still lights the underline.
 *
 * @returns Every format's toggle by name
 */
export const useTextFormatToggles = (): TextFormatToggles => ({
	bold: useTextFormatToggle("bold"),
	italic: useTextFormatToggle("italic"),
	underline: useTextFormatToggle("underline"),
	strikethrough: useTextFormatToggle("strikethrough"),
	code: useTextFormatToggle("code"),
});
