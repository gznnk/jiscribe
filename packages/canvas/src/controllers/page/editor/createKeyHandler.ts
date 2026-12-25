import type { EditorState, Transaction } from "prosemirror-state";
import { AllSelection } from "prosemirror-state";
import type { EditorView } from "prosemirror-view";

import {
	createBackspaceTransaction,
	createDeleteTransaction,
} from "./commands/joinParagraph";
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

export type HistoryDirection = "undo" | "redo";

type KeyHandlerParams = {
	/** The person asks to go back or forward in the history. */
	onHistoryRequest: (direction: HistoryDirection) => void;
	/** The person asks to leave the text (Escape). */
	onLeave: () => void;
};

/** Letters a browser formats an editable text by; the page has no use for them yet. */
const FORMAT_KEY_CODES: ReadonlySet<string> = new Set(["KeyB", "KeyI", "KeyU"]);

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
	({ onHistoryRequest, onLeave }: KeyHandlerParams) =>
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
		} else if (
			!(key === "Tab" && !altKey && !ctrlKey && !metaKey) &&
			!(isCommandKey && FORMAT_KEY_CODES.has(code))
		) {
			return false;
		}
		event.stopPropagation();
		return true;
	};
