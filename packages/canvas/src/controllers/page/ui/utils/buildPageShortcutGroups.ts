import type {
	CanvasMessages,
	CanvasMessageStrings,
} from "../../../../foundation/i18n/CanvasMessagesTypes";
import type { Command, KeyBinding } from "../../../commands/CommandTypes";
import {
	formatShortcutTokens,
	getPlatform,
	getPlatformShortcuts,
	resolveCommandLabel,
} from "../../../commands/CommandUtils";
import { RedoCommand } from "../../../commands/history/RedoCommand";
import { UndoCommand } from "../../../commands/history/UndoCommand";
import {
	EDIT_LINK_COMMAND_ID,
	EDIT_LINK_SHORTCUTS,
} from "../../../commands/text/EditLinkCommand";
import { ToggleHighlightCommand } from "../../../commands/text/ToggleHighlightCommand";
import {
	toggleTextFormatCommandId,
	toggleTextFormatCommands,
} from "../../../commands/text/ToggleTextFormatCommands";
import type {
	ShortcutEntry,
	ShortcutGroup,
} from "../../../ui/modal/ShortcutHelp/ShortcutHelpModal";
import { PARAGRAPH_SYMBOLS } from "../../paragraphSymbols";
import { PARAGRAPH_KIND_MESSAGE_KEYS } from "../paragraphKindMessageKeys";

/** The formats a page has: it draws no underline. */
const pageFormatCommands = toggleTextFormatCommands.filter(
	({ id }) => id !== toggleTextFormatCommandId("underline"),
);

/**
 * Lists the keys of a page and the symbols typed at the start of a line.
 *
 * @param locale - Picks the name of a command the messages give none
 */
export const buildPageShortcutGroups = (
	messages: CanvasMessages,
	locale: string,
): ShortcutGroup[] => {
	const listCommand = (command: Command): ShortcutEntry => ({
		id: command.id,
		label: resolveCommandLabel(command, messages, locale),
		tokens: formatShortcutTokens(getPlatformShortcuts(command.shortcuts!)[0]),
	});
	const listKey = (
		messageKey: keyof CanvasMessageStrings,
		binding: KeyBinding,
	): ShortcutEntry => ({
		id: messageKey,
		label: messages[messageKey],
		tokens: formatShortcutTokens(binding),
	});
	const isMac = getPlatform() === "mac";

	return [
		{
			title: messages.pageHelpFormats,
			entries: [
				...pageFormatCommands.map(listCommand),
				listCommand(ToggleHighlightCommand),
				{
					id: EDIT_LINK_COMMAND_ID,
					label: messages.menuLink,
					tokens: formatShortcutTokens(
						getPlatformShortcuts(EDIT_LINK_SHORTCUTS)[0],
					),
				},
			],
		},
		{
			title: messages.pageHelpParagraphs,
			entries: [
				listKey("pageHelpListIn", { code: "Tab" }),
				listKey("pageHelpListOut", { code: "Tab", shift: true }),
				listKey("pageHelpCodeLine", { code: "Enter" }),
				listKey("pageHelpLeaveCode", {
					code: "Enter",
					...(isMac ? { meta: true } : { ctrl: true }),
				}),
				listKey("pageHelpLineBreak", { code: "Enter", shift: true }),
			],
		},
		{
			title: messages.pageHelpSymbols,
			entries: PARAGRAPH_SYMBOLS.map(({ kind, symbols }) => ({
				id: kind,
				label: messages[PARAGRAPH_KIND_MESSAGE_KEYS[kind]],
				tokens: [symbols[0], ...formatShortcutTokens({ code: "Space" })],
			})),
		},
		{
			title: messages.pageHelpHistory,
			entries: [UndoCommand, RedoCommand].map(listCommand),
		},
	];
};
