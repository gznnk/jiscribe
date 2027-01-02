import type { CommandRegistry } from "../../../../commands/CommandRegistry";
import { TogglePreviewCommand } from "../../../../commands/view/TogglePreviewCommand";

/**
 * Whether a `previewToggle` item can be drawn on this canvas: the
 * `togglePreview` command is registered (a host can switch it off through
 * `CanvasConfig.commands`). Shared by the bar's resolution and the preview's
 * exit, so the two never disagree on it.
 *
 * @param commandRegistry Only the existence of `togglePreview` is read, not
 *   whether it can currently run.
 */
export const isPreviewToggleRegistered = (
	commandRegistry: CommandRegistry,
): boolean => commandRegistry.get(TogglePreviewCommand.id) !== undefined;
