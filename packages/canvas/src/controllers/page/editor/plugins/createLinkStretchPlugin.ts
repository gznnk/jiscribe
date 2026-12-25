import type { EditorState, Transaction } from "prosemirror-state";
import { Plugin, PluginKey } from "prosemirror-state";
import { Decoration, DecorationSet } from "prosemirror-view";

import { LINK_STRETCH_ATTRIBUTE } from "../../pageDomAttributes";

const linkStretchKey = new PluginKey<boolean>("pageLinkStretch");

/** Has the selected text be drawn as selected by the page, or by the browser again. */
export const setLinkStretchShown = (
	transaction: Transaction,
	isShown: boolean,
): Transaction => transaction.setMeta(linkStretchKey, isShown);

export const isLinkStretchShown = (state: EditorState): boolean =>
	linkStretchKey.getState(state)!;

/**
 * Makes the plugin that draws the selected text as selected while its link is typed in a
 * field elsewhere: the browser draws a selection only where the focus is.
 */
export const createLinkStretchPlugin = (): Plugin<boolean> =>
	new Plugin<boolean>({
		key: linkStretchKey,
		state: {
			init: () => false,
			apply: (transaction, isShown) =>
				transaction.getMeta(linkStretchKey) ?? isShown,
		},
		props: {
			decorations: (state) => {
				const { from, to, empty } = state.selection;
				return isLinkStretchShown(state) && !empty
					? DecorationSet.create(state.doc, [
							Decoration.inline(from, to, { [LINK_STRETCH_ATTRIBUTE]: "" }),
						])
					: null;
			},
		},
	});
