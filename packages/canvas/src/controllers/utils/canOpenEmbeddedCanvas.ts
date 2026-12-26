import { isEmbeddedCanvasState } from "../../states/objects/primitives/canvas/EmbeddedCanvasState";
import type { CanvasControllerState } from "../CanvasTypes";
import { isDrawingPath } from "./uiState/isDrawingPath";
import { isPreviewing } from "./uiState/previewState";

/**
 * Whether the `canvas` object may be opened on a screen of its own as the state
 * stands: the state is the main document (an opened one holds no canvas to
 * open), the id names a `canvas` object, the canvas is not in preview, and nothing
 * is under way that the switch would leave behind: a drag, a text edit, a path
 * placed vertex by vertex, or a command waiting for its busy indicator.
 *
 * @param state - The state the request would be made on
 * @param canvasId - Id of the object to open; one the document does not hold
 *   answers false
 */
export const canOpenEmbeddedCanvas = (
	state: CanvasControllerState,
	canvasId: string,
): boolean =>
	!state.isOpenedCanvas &&
	isEmbeddedCanvasState(state.objects[canvasId]) &&
	!isPreviewing(state) &&
	state.drag === null &&
	state.mode.kind !== "textEdit" &&
	!isDrawingPath(state) &&
	state.pendingBusyCommandId === null;
