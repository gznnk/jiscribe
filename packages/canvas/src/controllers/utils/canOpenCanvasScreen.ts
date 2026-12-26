import type { CanvasControllerState } from "../CanvasTypes";
import { isDrawingPath } from "./uiState/isDrawingPath";
import { isPreviewing } from "./uiState/previewState";

/**
 * Whether a `canvas` object on this screen may be opened on one of its own as the
 * state stands: the canvas is not in preview, and nothing is under way that the
 * switch would leave behind: a drag, a text edit, a path placed vertex by vertex,
 * or a command waiting for its busy indicator. Which object is to be opened, and
 * whether it is a `canvas`, is the caller's to check.
 *
 * @param state - The state the request would be made on; a caller that commits
 *   the text being edited passes the state after that commit
 */
export const canOpenCanvasScreen = (state: CanvasControllerState): boolean =>
	!isPreviewing(state) &&
	state.drag === null &&
	state.mode.kind !== "textEdit" &&
	!isDrawingPath(state) &&
	state.pendingBusyCommandId === null;
