import { parseMenuAction } from "./utils/menuActions";
import { handleCommand } from "../../../commands/handlers/handleCommand";
import { isCommandRunnable } from "../../../commands/utils/isCommandRunnable";
import type {
	CanvasEvent,
	GestureHandler,
} from "../../registry/GestureHandlerTypes";
import { isPerTargetInteraction } from "../utils/isPerTargetInteraction";

/**
 * GestureHandler that processes clicks on context menu items.
 * Handles events with targetKind "menu" and targetId "context-menu".
 *
 * targetAction format:
 * - `command:{commandId}` → execute the command and close the menu; one that
 *   cannot run is drawn disabled, and pressing it changes nothing
 * - none (the menu body between its items) → taken, and nothing changes
 */
export const ContextMenuHandler: GestureHandler = {
	supports(event: CanvasEvent) {
		return (
			event.targetKind === "menu" &&
			event.targetId === "context-menu" &&
			isPerTargetInteraction(event)
		);
	},

	handle(state, event, registries) {
		const action = parseMenuAction(event.targetAction);
		if (event.type === "click" && action?.kind === "command") {
			// `disabled` on the item does not keep the press away: pointer events
			// still reach the label inside a disabled button.
			const command = registries.command.get(action.commandId);
			if (command && !isCommandRunnable(state, command, registries)) {
				return state;
			}

			// Execute the COMMAND action
			const nextState = handleCommand(state, action.commandId, registries);

			// Close the context menu
			return {
				...nextState,
				contextMenuPosition: null,
			};
		}

		return state;
	},
};
