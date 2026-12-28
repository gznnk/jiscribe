import type { CanvasControllerState } from "../CanvasTypes";

/**
 * The document come back to with the canvas just left selected in it, so that the
 * person sees where they were.
 *
 * @param state - The document whose object the canvas is
 * @param canvasId - The canvas object left
 */
export const selectLeftCanvas = (
	state: CanvasControllerState,
	canvasId: string,
): CanvasControllerState => ({
	...state,
	selection: { objectIds: [canvasId], part: null },
	multiSelectGroup: null,
	selectionPolyRotation: null,
});
