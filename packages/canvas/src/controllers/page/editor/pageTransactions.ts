import { closeHistory, isHistoryTransaction } from "prosemirror-history";
import type { EditorState, Transaction } from "prosemirror-state";

const OWN_STEP_META = "pageOwnStep";
const INCOMING_META = "pageIncoming";

/** Makes the change one step of the undo history, joined by neither what is typed before it nor after. */
export const markOwnStep = (transaction: Transaction): Transaction =>
	transaction.setMeta(OWN_STEP_META, true);

/** Marks the change as a version of the page that came from outside, a step of its own too. */
export const markIncoming = (transaction: Transaction): Transaction =>
	markOwnStep(transaction).setMeta(INCOMING_META, true);

export const isIncoming = (transaction: Transaction): boolean =>
	transaction.getMeta(INCOMING_META) === true;

/** Whether the change is an undo step by itself (markOwnStep), an undo or a redo included. */
export const isOwnStep = (transaction: Transaction): boolean =>
	transaction.getMeta(OWN_STEP_META) === true ||
	isHistoryTransaction(transaction);

/**
 * Applies a change to the page, closing the undo step before and after one that is a step
 * by itself.
 */
export const applyPageTransaction = (
	state: EditorState,
	transaction: Transaction,
): EditorState => {
	// The history starts anew after an undo or a redo by itself.
	if (!isOwnStep(transaction) || isHistoryTransaction(transaction)) {
		return state.apply(transaction);
	}
	const changedState = state.apply(closeHistory(transaction));
	// In a transaction of its own: what the plugins add to the change (the ids of its new
	// paragraphs) belongs in its step.
	return changedState.apply(closeHistory(changedState.tr));
};
