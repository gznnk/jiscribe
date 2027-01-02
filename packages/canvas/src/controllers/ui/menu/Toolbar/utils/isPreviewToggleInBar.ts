import { isPreviewToggleRegistered } from "./isPreviewToggleRegistered";
import type { CommandRegistry } from "../../../../commands/CommandRegistry";
import type { ToolbarSection } from "../toolbarSections";

/**
 * Whether the declared bar holds a `previewToggle` item that
 * resolveToolbarSections would keep. Only that item's rule is applied; the
 * rest of the bar is not resolved.
 *
 * @param sections The declared bar (`toolbar.sections`, defaulting to
 *   `DEFAULT_TOOLBAR_SECTIONS`); only the item types are read.
 * @param commandRegistry Where `togglePreview` is looked up; false while it is
 *   missing, as resolution then drops the item.
 */
export const isPreviewToggleInBar = (
	sections: readonly ToolbarSection[],
	commandRegistry: CommandRegistry,
): boolean =>
	sections.some((section) =>
		section.items.some((item) => item.type === "previewToggle"),
	) && isPreviewToggleRegistered(commandRegistry);
