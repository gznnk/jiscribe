import { useMemo, useState } from "react";

import { LINK_SECTION_ID } from "../../commands/text/EditLinkCommand";

/** What of a page's own UI is open. */
export type PageMenusState = {
	/** The one menu that is open, named as in its `toggle:{id}`; null for none. */
	openMenuId: string | null;
	/** The selected text the link field was opened for (SelectedText); null while it is not open. */
	linkSelectionKey: string | null;
	/** Whether the link field is still to take the focus. */
	isLinkFieldFocusRequested: boolean;
	isHelpOpen: boolean;
};

/** Opens and closes them. The functions stay the same between renders. */
export type PageMenusActions = {
	/** Opens a menu in place of the one that is open, or closes it where it is that one. */
	toggleMenu: (menuId: string) => void;
	/** Opens the link field for a selected text and has it take the focus. */
	openLinkField: (selectionKey: string) => void;
	/** The link field has taken the focus. */
	settleLinkFieldFocus: () => void;
	/** Closes the help or the menu, whichever is open. */
	close: () => void;
	/** Opens the shortcut help, which closes the menu that is open. */
	openHelp: () => void;
};

const NOTHING_OPEN: PageMenusState = {
	openMenuId: null,
	linkSelectionKey: null,
	isLinkFieldFocusRequested: false,
	isHelpOpen: false,
};

/** Holds what of a page's own UI is open: one menu at a time, or the help. */
export const usePageMenus = (): PageMenusState & PageMenusActions => {
	const [state, setState] = useState(NOTHING_OPEN);
	const actions = useMemo<PageMenusActions>(
		() => ({
			toggleMenu: (menuId) => {
				setState(({ openMenuId }) => ({
					...NOTHING_OPEN,
					openMenuId: openMenuId === menuId ? null : menuId,
				}));
			},
			openLinkField: (selectionKey) => {
				setState({
					openMenuId: LINK_SECTION_ID,
					linkSelectionKey: selectionKey,
					isLinkFieldFocusRequested: true,
					isHelpOpen: false,
				});
			},
			settleLinkFieldFocus: () => {
				setState((current) => ({
					...current,
					isLinkFieldFocusRequested: false,
				}));
			},
			close: () => {
				setState(NOTHING_OPEN);
			},
			openHelp: () => {
				setState({ ...NOTHING_OPEN, isHelpOpen: true });
			},
		}),
		[],
	);
	return { ...state, ...actions };
};
