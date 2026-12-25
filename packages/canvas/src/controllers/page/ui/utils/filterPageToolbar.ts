import { RedoCommand } from "../../../commands/history/RedoCommand";
import { UndoCommand } from "../../../commands/history/UndoCommand";
import { ShortcutHelpCommand } from "../../../commands/view/ShortcutHelpCommand";
import {
	DEFAULT_TOOLBAR_HELP_SECTION,
	DEFAULT_TOOLBAR_HISTORY_SECTION,
	type ToolbarSection,
} from "../../../ui/menu/Toolbar/toolbarSections";
import {
	arrangeToolbarPills,
	type ToolbarPills,
} from "../../../ui/menu/Toolbar/utils/arrangeToolbarPills";

/** What a page has for a toolbar whose host names no sections. */
const DEFAULT_PAGE_SECTIONS: readonly ToolbarSection[] = [
	DEFAULT_TOOLBAR_HISTORY_SECTION,
	DEFAULT_TOOLBAR_HELP_SECTION,
];

/** The commands of the canvas's bar a page has too. */
const PAGE_COMMAND_IDS: ReadonlySet<string> = new Set([
	UndoCommand.id,
	RedoCommand.id,
	ShortcutHelpCommand.id,
]);

/** An item a page can draw. */
export type PageToolbarItem = Extract<
	ToolbarSection["items"][number],
	{ type: "slot" | "divider" | "command" }
>;

const isPageToolbarItem = (
	item: ToolbarSection["items"][number],
): item is PageToolbarItem =>
	item.type === "slot" ||
	item.type === "divider" ||
	(item.type === "command" && PAGE_COMMAND_IDS.has(item.commandId));

/** Leaves the first of dividers that stand side by side once what was between them is gone. */
const dropDoubledDividers = (
	items: readonly PageToolbarItem[],
): PageToolbarItem[] =>
	items.filter(
		(item, index) =>
			item.type !== "divider" || items[index - 1]?.type !== "divider",
	);

/**
 * Leaves of a canvas's toolbar what means something on a page, as the two pills it is
 * drawn as: the host's slots, undo, redo and the help, in the order declared. A section
 * goes to the side it is packed against; `collapsedAlign` is not looked at, a page having
 * no collapsed form.
 *
 * @param sections - The host's `toolbar.sections`; undefined for undo, redo and the help
 */
export const filterPageToolbar = (
	sections: readonly ToolbarSection[] = DEFAULT_PAGE_SECTIONS,
): ToolbarPills =>
	arrangeToolbarPills(
		sections.map(({ id, align = "start", items }) => ({
			id,
			align,
			collapsedAlign: align,
			items: dropDoubledDividers(items.filter(isPageToolbarItem)),
		})),
	);
