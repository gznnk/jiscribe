import type { CanvasControllerState } from "../../CanvasTypes";
import type { ICanvasRegistries } from "../../registries/ICanvasRegistries";
import { isPreviewing } from "../../utils/uiState/previewState";

type RegisteredCommand = NonNullable<
	ReturnType<ICanvasRegistries["command"]["get"]>
>;

/**
 * Whether a command with an `execute` may run now: neither a drag nor preview
 * refuses it, and its `canExecute` passes. Only a `"view"` command runs while a
 * drag is under way. Every drag frame is rebuilt from the drag's start
 * snapshot, so anything else a command changes mid-drag — the objects, or the
 * selection the drag reads — is discarded or misapplied on the next frame
 * while its commit stays in the history; a command without a category (a
 * plugin's commonly has none) is refused with the rest. Preview refuses the
 * same commands for its whole length, since nothing but the view changes
 * there. The drag is judged here rather than in `canExecute`, so a shortcut
 * the canvas claims is still swallowed rather than falling through to the
 * browser (same split as canNavigateHistory).
 *
 * @param state - The state the command would run on
 * @param command - The registered command, `execute` or not; handleCommand
 *   asks about every press, the history handle about undo / redo
 * @param registries - Passed on to `canExecute`
 */
export const isCommandRunnable = (
	state: CanvasControllerState,
	command: RegisteredCommand,
	registries: ICanvasRegistries,
): boolean =>
	(command.category === "view" ||
		(state.drag === null && !isPreviewing(state))) &&
	command.canExecute(state, registries);
