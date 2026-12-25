import type { EditorState, Transaction } from "prosemirror-state";
import { Plugin, PluginKey } from "prosemirror-state";
import { Decoration, DecorationSet } from "prosemirror-view";

import { SELECTED_ATTRIBUTE } from "../../pageDomAttributes";
import { readBlockId } from "../followSelection";
import { isIncoming } from "../pageTransactions";

type SelectionMarks = {
	/** The ids of the marked blocks. */
	ids: ReadonlySet<string>;
	/** What draws them, on the page as it is. */
	decorations: DecorationSet;
};

const NO_MARKS: SelectionMarks = {
	ids: new Set(),
	decorations: DecorationSet.empty,
};

const selectionMarkKey = new PluginKey<SelectionMarks>("pageSelectionMarks");

/** Marks the blocks of the ids there are on the page, and nothing else. */
const createMarks = (
	{ doc }: Pick<Transaction, "doc">,
	ids: ReadonlySet<string>,
): SelectionMarks => {
	const presentIds = new Set<string>();
	const decorations: Decoration[] = [];
	if (ids.size > 0) {
		doc.forEach((block, position) => {
			const id = readBlockId(block);
			if (id !== null && ids.has(id)) {
				presentIds.add(id);
				decorations.push(
					Decoration.node(position, position + block.nodeSize, {
						[SELECTED_ATTRIBUTE]: "",
					}),
				);
			}
		});
	}
	return decorations.length === 0
		? NO_MARKS
		: { ids: presentIds, decorations: DecorationSet.create(doc, decorations) };
};

/** Has the change mark the blocks of the ids in the place of those marked so far. */
export const setSelectionMarks = (
	transaction: Transaction,
	ids: readonly string[],
): Transaction => transaction.setMeta(selectionMarkKey, new Set(ids));

/** The ids of the marked blocks; in no order. */
export const readMarkedIds = (state: EditorState): ReadonlySet<string> =>
	selectionMarkKey.getState(state)!.ids;

/**
 * Makes the plugin that holds which blocks are marked as selected, apart from the
 * selected text: a program selects by these, and a letter typed next leaves them alone.
 * What the person does next takes the marks off; a change from outside keeps those of the
 * blocks it leaves on the page.
 */
export const createSelectionMarkPlugin = (): Plugin<SelectionMarks> =>
	new Plugin<SelectionMarks>({
		key: selectionMarkKey,
		state: {
			init: () => NO_MARKS,
			apply: (transaction, marks) => {
				const nextIds = transaction.getMeta(selectionMarkKey);
				if (nextIds !== undefined) {
					return createMarks(transaction, nextIds);
				}
				if (marks === NO_MARKS) {
					return marks;
				}
				if (isIncoming(transaction)) {
					return createMarks(transaction, marks.ids);
				}
				return transaction.docChanged || transaction.selectionSet
					? NO_MARKS
					: marks;
			},
		},
		props: {
			decorations: (state) => selectionMarkKey.getState(state)!.decorations,
		},
	});
