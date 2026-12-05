import { insertFlowChild } from "./utils/insertFlowChild";
import { parseMenuAction } from "./utils/menuActions";
import { handleCommand } from "../../../commands/handlers/handleCommand";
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
 * - `command:{commandId}` → execute the command and close the menu
 * - `flow-insert:{childType}` → put a new child into the flow at the place the
 *   menu was opened for (`contextMenuPosition.flowInsert`, insertFlowChild) and
 *   close the menu; with no such place, or one the document no longer has (a
 *   delete, an undo or an external sync since), only close it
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
		if (event.type !== "click") {
			return state;
		}
		const action = parseMenuAction(event.targetAction);
		if (action?.kind === "command") {
			// Execute the COMMAND action
			const nextState = handleCommand(state, action.commandId, registries);

			// Close the context menu
			return {
				...nextState,
				contextMenuPosition: null,
			};
		}
		if (action?.kind === "flowInsert") {
			const target = state.contextMenuPosition?.flowInsert;
			const inserted =
				target === undefined
					? null
					: insertFlowChild(state, target, action.childType, registries);
			return { ...(inserted ?? state), contextMenuPosition: null };
		}

		return state;
	},
};
