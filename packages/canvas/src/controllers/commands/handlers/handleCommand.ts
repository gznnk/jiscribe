import type { CanvasControllerState } from "../../CanvasTypes";
import type { ICanvasRegistries } from "../../registries/ICanvasRegistries";
import { isCommandRunnable } from "../utils/isCommandRunnable";

/**
 * Handles a press of a command from any entry: the COMMAND action (a shortcut,
 * a host's dispatch) and the menu gesture handlers alike. Runs it through
 * executeCommand, except one declaring a `busyLabel`: that one is recorded as
 * `pendingBusyCommandId` for useRunPendingCommand to run once its indicator is
 * on screen. A busy command isCommandRunnable refuses, or one pressed while a
 * command is pending, records nothing.
 */
export const handleCommand = (
	state: CanvasControllerState,
	commandId: string,
	registries: ICanvasRegistries,
): CanvasControllerState => {
	const command = registries.command.get(commandId);
	if (command?.busyLabel === undefined || command.execute === undefined) {
		return executeCommand(state, commandId, registries);
	}
	if (
		state.pendingBusyCommandId !== null ||
		!isCommandRunnable(state, command, registries)
	) {
		return state;
	}
	return { ...state, pendingBusyCommandId: commandId };
};

/**
 * Runs a command now, `busyLabel` or not: handleCommand's path for every other
 * command, and RUN_PENDING_COMMAND's for the pending one.
 * Executes the Command registered in the canvas's command registry and returns a
 * new CanvasControllerState. History recording is delegated to canvasReducer.
 * Command lookup and execution both flow through the passed-in `registries` (#165).
 *
 * Whether the command runs is isCommandRunnable's answer, the drag and
 * preview rules included. Escape mid-marquee does not come here: it is taken as CANCEL_DRAG
 * instead (useKeyboardShortcuts).
 */
export const executeCommand = (
	state: CanvasControllerState,
	commandId: string,
	registries: ICanvasRegistries,
): CanvasControllerState => {
	const command = registries.command.get(commandId);

	if (!command) {
		console.warn(`Command not found: ${commandId}`);
		return state;
	}

	if (!command.execute) {
		// Callback-executed command (definition-only registration, e.g. paste):
		// reaching here means a caller dispatched COMMAND without wiring the callback.
		console.warn(
			`Command is callback-executed, not dispatchable: ${commandId}`,
		);
		return state;
	}

	if (!isCommandRunnable(state, command, registries)) {
		return state;
	}

	return command.execute(state, registries);
};
