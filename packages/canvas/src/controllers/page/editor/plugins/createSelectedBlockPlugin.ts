import { NodeSelection, Plugin } from "prosemirror-state";

import { isIncoming } from "../pageTransactions";

/**
 * Keeps a selected block selected, and the page as it is, while a word is composed over it.
 * No browser lets a script stop a composition from writing, so ProseMirror is told of none
 * and what it reads off the screen is refused, which has it draw the page again.
 */
export const createSelectedBlockPlugin = (): Plugin => {
	let isRefusing = false;
	const endSoon = (): void => {
		// ProseMirror reads the screen in the microtask after the event.
		queueMicrotask(() => {
			queueMicrotask(() => {
				isRefusing = false;
			});
		});
	};
	return new Plugin({
		filterTransaction: (transaction) =>
			!isRefusing ||
			isIncoming(transaction) ||
			!(transaction.docChanged || transaction.selectionSet),
		props: {
			handleDOMEvents: {
				compositionstart: ({ editable, state }) => {
					isRefusing = editable && state.selection instanceof NodeSelection;
					return isRefusing;
				},
				compositionupdate: () => isRefusing,
				compositionend: () => {
					const wasRefusing = isRefusing;
					endSoon();
					return wasRefusing;
				},
				blur: () => {
					endSoon();
				},
				// Drawing the page again can end a composition without a `compositionend`.
				keydown: (_view, { isComposing }) => {
					isRefusing &&= isComposing;
				},
				mousedown: () => {
					isRefusing = false;
				},
			},
		},
	});
};
