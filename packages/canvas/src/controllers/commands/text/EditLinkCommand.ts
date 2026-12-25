import type { CanvasControllerState } from "../../CanvasTypes";
import type { ICanvasRegistries } from "../../registries/ICanvasRegistries";
import { readSelectionStyle } from "../../style/walk/readSelectionStyle";
import { closeStencilPopups } from "../../utils/uiState/closeStencilPopups";
import type { ExecutableCommand, PlatformKeyBindings } from "../CommandTypes";
import { matchesPlatformKeyBindings } from "../CommandUtils";

export const EDIT_LINK_SHORTCUTS: PlatformKeyBindings = {
	mac: [{ code: "KeyK", meta: true }],
	win: [{ code: "KeyK", ctrl: true }],
	default: [{ code: "KeyK", ctrl: true }],
};

/** Id of the floating menu's section the link field opens in (`objectMenuOpenId`). */
export const LINK_SECTION_ID = "link";

export const EDIT_LINK_COMMAND_ID = "editLink";

/**
 * Names the section offered to the selection that draws the link field, in the
 * form the chrome is in (findLinkFieldSectionId); undefined when none does.
 */
type LinkFieldSectionFinder = (
	state: CanvasControllerState,
	registries: ICanvasRegistries,
) => string | undefined;

/** What shows the link field: the floating menu's section, or the sidebar and its section. */
const showLinkField = (
	state: CanvasControllerState,
	sectionId: string,
): Partial<CanvasControllerState> => {
	if (!state.isChromeExpanded) {
		return { objectMenuOpenId: LINK_SECTION_ID };
	}
	const { propertyPanel } = state;
	return {
		propertyPanel: {
			isOpen: true,
			collapsedSectionIds: propertyPanel.collapsedSectionIds.filter(
				(collapsedId) => collapsedId !== sectionId,
			),
		},
	};
};

/**
 * Creates the command that shows the link field for the selected text and asks for
 * the focus on it (`linkFieldFocusRequest`): the floating menu's, or in the
 * expanded chrome the properties sidebar's, opening the sidebar and expanding the
 * section where they are not. A field already shown stays shown and takes the
 * focus.
 *
 * The command changes what the canvas shows and never the document, so it records
 * no history; the field writes the link itself. Not a `"view"` command all the
 * same: there is nothing to link in preview or mid-drag, which would let one run.
 *
 * @param findSectionId - Asked for the section to show. Handed in, the sections
 *   being computed in the ui layer, above this one
 */
export const createEditLinkCommand = (
	findSectionId: LinkFieldSectionFinder,
): ExecutableCommand => ({
	id: EDIT_LINK_COMMAND_ID,
	label: { en: "Link", ja: "リンク" },
	category: "edit",
	shortcuts: EDIT_LINK_SHORTCUTS,

	// Text to link is not enough: a selection of several types may be offered no
	// field to type into.
	canExecute: (state, registries) =>
		readSelectionStyle(state, "link", registries).kind !== "none" &&
		findSectionId(state, registries) !== undefined,

	execute: (state, registries) => {
		const sectionId = findSectionId(state, registries);
		if (sectionId === undefined) {
			return state;
		}
		return {
			...state,
			...showLinkField(state, sectionId),
			linkFieldFocusRequest: state.selection,
			// The floating menu is not drawn while the context menu is up.
			contextMenuPosition: null,
			// The Other shapes popover would take the field's Escape.
			...closeStencilPopups(),
		};
	},
});

/**
 * Whether a keystroke is the link command's, for the text editor, whose keystrokes
 * never reach the canvas's shortcut handling (useKeyboardShortcuts skips an
 * editable target).
 *
 * @param event - The keydown, as the editor's surface received it; an IME
 *   composition is not looked at here, so the editor has to rule that out itself
 * @returns True for Cmd+K on a Mac and Ctrl+K elsewhere (getPlatform)
 */
export const isEditLinkShortcut = (
	event: Pick<
		KeyboardEvent,
		"code" | "key" | "ctrlKey" | "shiftKey" | "altKey" | "metaKey"
	>,
): boolean => matchesPlatformKeyBindings(EDIT_LINK_SHORTCUTS, event);
