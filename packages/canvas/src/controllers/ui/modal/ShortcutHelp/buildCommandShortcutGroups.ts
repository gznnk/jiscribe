import type { ShortcutEntry, ShortcutGroup } from "./ShortcutHelpModal";
import type {
	CanvasMessages,
	CanvasMessageStrings,
} from "../../../../foundation/i18n/CanvasMessagesTypes";
import type { CommandRegistry } from "../../../commands/CommandRegistry";
import type { Command } from "../../../commands/CommandTypes";
import {
	formatShortcutTokens,
	getPlatformShortcuts,
	resolveCommandLabel,
} from "../../../commands/CommandUtils";

/** Display order of categories */
const CATEGORY_ORDER: NonNullable<Command["category"]>[] = [
	"edit",
	"selection",
	"arrange",
	"view",
];

/** Message key of each category heading */
const CATEGORY_MESSAGE_KEYS: Record<
	NonNullable<Command["category"]>,
	keyof CanvasMessageStrings
> = {
	edit: "shortcutHelpCategoryEdit",
	selection: "shortcutHelpCategorySelection",
	arrange: "shortcutHelpCategoryArrange",
	view: "shortcutHelpCategoryView",
};

/**
 * Pulls shortcut-bearing commands from the commandRegistry and groups them by
 * category order.
 */
export const buildCommandShortcutGroups = (
	messages: CanvasMessages,
	locale: string,
	commandRegistry: CommandRegistry,
): ShortcutGroup[] => {
	const allCommands = commandRegistry.getAll();

	return CATEGORY_ORDER.map((category) => {
		const entries: ShortcutEntry[] = [];

		for (const command of allCommands) {
			if (command.category !== category || command.shortcuts === undefined) {
				continue;
			}
			// Show the first platform-specific shortcut as the representative
			const binding = getPlatformShortcuts(command.shortcuts)[0];
			if (binding === undefined) {
				continue;
			}
			entries.push({
				id: command.id,
				label: resolveCommandLabel(command, messages, locale),
				tokens: formatShortcutTokens(binding),
			});
		}

		return { title: messages[CATEGORY_MESSAGE_KEYS[category]], entries };
	}).filter((group) => group.entries.length > 0);
};
