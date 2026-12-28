import type { CanvasDocumentsState } from "./CanvasDocumentsTypes";

/**
 * Puts the main document back on screen, as it stands. Everything the opened
 * screen held goes with it, the camera included.
 *
 * @param documents - What was committed in the opened canvas is already in `main`; an
 *   edit still open there is lost
 */
export const closeOpenedCanvas = (
	documents: CanvasDocumentsState,
): CanvasDocumentsState => ({
	...documents,
	opened: null,
	awaitedHostHistoryCount: 0,
});
