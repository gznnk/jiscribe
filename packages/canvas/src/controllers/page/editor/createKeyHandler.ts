import type { EditorState, Transaction } from "prosemirror-state";
import { AllSelection } from "prosemirror-state";
import type { EditorView } from "prosemirror-view";

import { createListLevelTransaction } from "./commands/changeListLevel";
import {
	createBackspaceTransaction,
	createDeleteTransaction,
} from "./commands/joinParagraph";
import { createFormatToggleTransaction } from "./commands/setTextStyle";
import {
	createEnterTransaction,
	createLeaveCodeTransaction,
	createLineBreakTransaction,
} from "./commands/splitParagraph";
import {
	getPlatform,
	matchesPlatformKeyBindings,
} from "../../commands/CommandUtils";
import { RedoCommand } from "../../commands/history/RedoCommand";
import { UndoCommand } from "../../commands/history/UndoCommand";
import { isEditLinkShortcut } from "../../commands/text/EditLinkCommand";
import { isToggleHighlightShortcut } from "../../commands/text/ToggleHighlightCommand";
import { findTextFormatByShortcut } from "../../commands/text/ToggleTextFormatCommands";

export type HistoryDirection = "undo" | "redo";

export type KeyHandlerParams = {
	/** The person asks to go back or forward in the history. */
	onHistoryRequest: (direction: HistoryDirection) => void;
	/** The person asks to highlight the selected text or take the highlight off it. */
	onHighlightRequest: () => void;
	/** The person asks for the link of the selected text to be typed. */
	onLinkRequest: () => void;
	/** The person asks to leave the text (Escape). */
	onLeave: () => void;
};

type DeletionKey = "Backspace" | "Delete";

/** Which way a key deletes, whatever is held with it; on a Mac Ctrl+H and Ctrl+D do too. */
const readDeletionKey = ({
	key,
	code,
	ctrlKey,
	shiftKey,
}: KeyboardEvent): DeletionKey | null => {
	if (key === "Backspace") {
		return "Backspace";
	}
	// Shift+Delete is the cut of Windows.
	if (key === "Delete" && !shiftKey) {
		return "Delete";
	}
	if (ctrlKey && getPlatform() === "mac") {
		if (code === "KeyH") {
			return "Backspace";
		}
		if (code === "KeyD") {
			return "Delete";
		}
	}
	return null;
};

const createEnterKeyTransaction = (
	state: EditorState,
	{ shiftKey, altKey, ctrlKey, metaKey }: KeyboardEvent,
): Transaction | null => {
	if (altKey) {
		return null;
	}
	if (ctrlKey || metaKey) {
		return createLeaveCodeTransaction(state);
	}
	return shiftKey
		? createLineBreakTransaction(state)
		: createEnterTransaction(state);
};

/**
 * Makes ProseMirror's `handleKeyDown` for the page. A key the page has a use for goes no
 * further than the page, done with or not: a host that hears it would act on it too, as
 * VSCode does on Ctrl+B. It is not called while a word is being composed.
 *
 * @returns The handler, which answers whether the browser is to be kept from the key
 */
export const createKeyHandler =
	({
		onHistoryRequest,
		onHighlightRequest,
		onLinkRequest,
		onLeave,
	}: KeyHandlerParams) =>
	(view: EditorView, event: KeyboardEvent): boolean => {
		const { state } = view;
		const { key, code, altKey, ctrlKey, metaKey, shiftKey } = event;
		const dispatchOrNothing = (transaction: Transaction | null): void => {
			if (transaction !== null) {
				view.dispatch(transaction);
			}
		};

		const deletionKey = readDeletionKey(event);
		if (deletionKey !== null) {
			event.stopPropagation();
			const transaction =
				deletionKey === "Backspace"
					? createBackspaceTransaction(state)
					: createDeleteTransaction(state);
			dispatchOrNothing(transaction);
			return transaction !== null;
		}

		const isCommandKey =
			!altKey && !shiftKey && (getPlatform() === "mac" ? metaKey : ctrlKey);
		const format = findTextFormatByShortcut(event);
		if (matchesPlatformKeyBindings(UndoCommand.shortcuts!, event)) {
			onHistoryRequest("undo");
		} else if (matchesPlatformKeyBindings(RedoCommand.shortcuts!, event)) {
			onHistoryRequest("redo");
		} else if (key === "Enter") {
			dispatchOrNothing(createEnterKeyTransaction(state, event));
		} else if (key === "Escape") {
			onLeave();
		} else if (isCommandKey && code === "KeyA") {
			dispatchOrNothing(state.tr.setSelection(new AllSelection(state.doc)));
		} else if (key === "Tab" && !altKey && !ctrlKey && !metaKey) {
			dispatchOrNothing(
				createListLevelTransaction(state, shiftKey ? "out" : "in"),
			);
		} else if (format !== undefined) {
			dispatchOrNothing(createFormatToggleTransaction(state, format));
		} else if (isToggleHighlightShortcut(event)) {
			onHighlightRequest();
		} else if (isEditLinkShortcut(event)) {
			onLinkRequest();
		} else {
			return false;
		}
		event.stopPropagation();
		return true;
	};
