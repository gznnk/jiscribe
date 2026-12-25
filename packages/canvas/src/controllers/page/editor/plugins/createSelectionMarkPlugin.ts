import type { Node } from "prosemirror-model";
import type { EditorState, Transaction } from "prosemirror-state";
import { Plugin, PluginKey } from "prosemirror-state";
import type { EditorView } from "prosemirror-view";

import { SELECTED_ATTRIBUTE } from "../../pageDomAttributes";
import { readBlockId } from "../followSelection";
import { isIncoming } from "../pageTransactions";

const NO_IDS: ReadonlySet<string> = new Set();

const selectionMarkKey = new PluginKey<ReadonlySet<string>>(
	"pageSelectionMarks",
);

/** Those of the ids the page has a block of. */
const keepPresentIds = (
	pageNode: Node,
	ids: ReadonlySet<string>,
): ReadonlySet<string> => {
	const presentIds = new Set<string>();
	for (const block of ids.size === 0 ? [] : pageNode.children) {
		const id = readBlockId(block);
		if (id !== null && ids.has(id)) {
			presentIds.add(id);
		}
	}
	return presentIds.size === 0 ? NO_IDS : presentIds;
};

/** Writes the marks onto the elements where they differ from what is there. */
const writeMarks = ({ dom, state }: EditorView): void => {
	const markedIds = readMarkedIds(state);
	// The page draws one element per block and nothing between them.
	let element = dom.firstElementChild;
	for (const block of state.doc.children) {
		if (element === null) {
			return;
		}
		const isMarked = markedIds.has(readBlockId(block) ?? "");
		if (element.hasAttribute(SELECTED_ATTRIBUTE) !== isMarked) {
			element.toggleAttribute(SELECTED_ATTRIBUTE, isMarked);
		}
		element = element.nextElementSibling;
	}
};

/** Has the change mark the blocks of the ids in the place of those marked so far. */
export const setSelectionMarks = (
	transaction: Transaction,
	ids: readonly string[],
): Transaction => transaction.setMeta(selectionMarkKey, new Set(ids));

/** The ids of the marked blocks; in no order. */
export const readMarkedIds = (state: EditorState): ReadonlySet<string> =>
	selectionMarkKey.getState(state)!;

/**
 * Makes the plugin that holds which blocks are marked as selected, apart from the
 * selected text: a program selects by these, and a letter typed next leaves them alone.
 * What the person does next takes the marks off; a change from outside keeps those of the
 * blocks it leaves on the page.
 *
 * The marks are written on the elements (SELECTED_ATTRIBUTE), not drawn as decorations,
 * for the reason createParagraphMarkerPlugin has, whose views of the blocks this one
 * relies on for ProseMirror to pass over them.
 */
export const createSelectionMarkPlugin = (): Plugin<ReadonlySet<string>> =>
	new Plugin<ReadonlySet<string>>({
		key: selectionMarkKey,
		state: {
			init: () => NO_IDS,
			apply: (transaction, markedIds) => {
				const nextIds = transaction.getMeta(selectionMarkKey);
				if (nextIds !== undefined) {
					return keepPresentIds(transaction.doc, nextIds);
				}
				if (markedIds.size === 0) {
					return markedIds;
				}
				if (isIncoming(transaction)) {
					return keepPresentIds(transaction.doc, markedIds);
				}
				return transaction.docChanged || transaction.selectionSet
					? NO_IDS
					: markedIds;
			},
		},
		view: (createdView) => {
			// A page loaded in place of another keeps the elements of the blocks they share.
			writeMarks(createdView);
			return {
				update: (view, previousState) => {
					// With blocks marked every time: an element can be made anew with the page
					// unchanged.
					if (
						readMarkedIds(view.state).size > 0 ||
						readMarkedIds(previousState).size > 0
					) {
						writeMarks(view);
					}
				},
			};
		},
	});
