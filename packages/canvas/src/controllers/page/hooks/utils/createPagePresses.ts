import type { ParagraphKind } from "@jiscribe/doc";
import { ParagraphKinds } from "@jiscribe/doc";
import type { MouseEvent, RefObject } from "react";

import { RedoCommand } from "../../../commands/history/RedoCommand";
import { UndoCommand } from "../../../commands/history/UndoCommand";
import { EDIT_LINK_COMMAND_ID } from "../../../commands/text/EditLinkCommand";
import { toggleTextFormatCommandId } from "../../../commands/text/ToggleTextFormatCommands";
import { ShortcutHelpCommand } from "../../../commands/view/ShortcutHelpCommand";
import { toStyleIntent } from "../../../style/intent/toStyleIntent";
import { TEXT_FORMATS } from "../../../style/TextFormat";
import { parseMenuAction } from "../../../utils/menuActions";
import type { PageEditor } from "../../editor/createPageEditor";
import { PAGE_CONTROL_ATTRIBUTE } from "../../pageDomAttributes";
import {
	PARAGRAPH_KIND_PROPERTY,
	TOGGLE_HEADING_NUMBERS_ID,
} from "../../ui/pageMenuActions";
import type { PageMenusActions } from "../usePageMenus";

/** What sees to presses of its own: a host's slot, the link field, the help. */
const OWN_PRESSES_SELECTOR = '[data-gesture="none"]';

const runCommand = (
	commandId: string,
	editor: PageEditor,
	{ openHelp }: PageMenusActions,
): void => {
	switch (commandId) {
		case UndoCommand.id:
			editor.requestHistoryStep("undo");
			return;
		case RedoCommand.id:
			editor.requestHistoryStep("redo");
			return;
		case ShortcutHelpCommand.id:
			openHelp();
			return;
		case EDIT_LINK_COMMAND_ID:
			editor.requestLink();
			return;
		case TOGGLE_HEADING_NUMBERS_ID:
			editor.toggleHeadingNumbers();
			return;
	}
	const format = TEXT_FORMATS.find(
		(textFormat) => toggleTextFormatCommandId(textFormat) === commandId,
	);
	if (format !== undefined) {
		editor.toggleTextFormat(format);
	}
};

const writeProperty = (
	property: string,
	value: string,
	editor: PageEditor,
): void => {
	if (property === PARAGRAPH_KIND_PROPERTY) {
		if (ParagraphKinds.includes(value as ParagraphKind)) {
			editor.setParagraphKind(value as ParagraphKind);
		}
		return;
	}
	const intent = toStyleIntent(property, value);
	if (intent !== undefined) {
		editor.applyStyleIntent(intent);
	}
};

const closestTo = ({ target }: MouseEvent, selector: string): Element | null =>
	target instanceof Element ? target.closest(selector) : null;

/** Keeps the focus and the selection in the text under a press on a pill or the text menu. */
const keepTextFocus = (event: MouseEvent): void => {
	const nearest = closestTo(
		event,
		`${OWN_PRESSES_SELECTOR}, [${PAGE_CONTROL_ATTRIBUTE}]`,
	);
	if (nearest?.hasAttribute(PAGE_CONTROL_ATTRIBUTE) === true) {
		event.preventDefault();
	}
};

type PagePressHandlers = Record<
	"onClick" | "onPointerDown" | "onMouseDown",
	(event: MouseEvent) => void
>;

/**
 * Makes the handlers, for the element around the page, of every press on its pills and
 * menus: what a press does is read off its `data-action` (menuActions). A button pressed
 * by the keyboard comes as a click too.
 */
export const createPagePresses = (
	editorRef: RefObject<PageEditor | null>,
	menus: PageMenusActions,
): PagePressHandlers => {
	const handleClick = (event: MouseEvent): void => {
		const editor = editorRef.current;
		const pressed = closestTo(event, "[data-action]");
		// Asked first: what a host puts in its slot may have a `data-action` of its own.
		const ownPresses = closestTo(event, OWN_PRESSES_SELECTOR);
		if (
			editor === null ||
			!(pressed instanceof HTMLElement) ||
			(ownPresses !== null && event.currentTarget.contains(ownPresses))
		) {
			return;
		}
		const action = parseMenuAction(pressed.dataset.action);
		switch (action?.kind) {
			case "command":
				runCommand(action.commandId, editor, menus);
				return;
			case "toggle":
				menus.toggleMenu(action.id);
				return;
			case "set":
				writeProperty(action.property, action.value, editor);
				menus.close();
		}
	};
	return {
		onClick: handleClick,
		onPointerDown: keepTextFocus,
		onMouseDown: keepTextFocus,
	};
};
