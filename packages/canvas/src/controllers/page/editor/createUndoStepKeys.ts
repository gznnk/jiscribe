import { undoDepth } from "prosemirror-history";
import type { EditorState } from "prosemirror-state";

/** Gives each document handed over the key of the undo step its change is in. */
export type UndoStepKeys = {
	/**
	 * The key of the document about to be handed over (CanvasCommitInfo). Call it for every
	 * one: a key is kept for as long as the history has not gained or lost a step since.
	 *
	 * @param state - The state the document is of
	 * @param isTyped - Whether its change may share an undo step with the one before
	 * @returns Null for a change that is a step by itself
	 */
	readNextKey: (state: EditorState, isTyped: boolean) => string | null;
	/** Has the next key be another, whatever the history's depth: the page is another one. */
	forget: () => void;
};

/**
 * Makes the keys of one page's history. What is typed into the step the last document was
 * in is told by the history's depth, which every new step changes, past its limit too:
 * there it falls back by many at once.
 */
export const createUndoStepKeys = (): UndoStepKeys => {
	let last: { depth: number; key: string | null } | null = null;
	return {
		readNextKey: (state, isTyped) => {
			const depth = undoDepth(state);
			const isSameStep = last !== null && last.depth === depth;
			const key = isTyped
				? ((isSameStep ? last!.key : null) ?? crypto.randomUUID())
				: null;
			last = { depth, key };
			return key;
		},
		forget: () => {
			last = null;
		},
	};
};
