import { isNestedCanvasState } from "../../../states/objects/primitives/canvas/NestedCanvasState";
import type { CanvasControllerState } from "../../CanvasTypes";
import { isDrawingPath } from "../uiState/isDrawingPath";
import { isPreviewing } from "../uiState/previewState";

/**
 * Whether the canvas object may be entered as the state stands: nobody is
 * inside a canvas yet, the id names a `canvas` object of the document being
 * edited, the canvas is not in preview (the host's view-only included), and
 * neither a drag, a text edit nor a path placed vertex by vertex is open.
 *
 * @param state - The state the request would be made on
 * @param frameId - Id of the object to enter; one the document does not hold
 *   answers false
 * @returns True even for a frame with a side of 0, which only applying the
 *   request finds out and refuses (enterCanvas)
 */
export const canEnterCanvas = (
	state: CanvasControllerState,
	frameId: string,
): boolean =>
	state.enteredCanvas === null &&
	isNestedCanvasState(state.objects[frameId]) &&
	!isPreviewing(state) &&
	state.drag === null &&
	state.mode.kind !== "textEdit" &&
	!isDrawingPath(state);
