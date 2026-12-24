import type { CanvasFileState } from "./CanvasFileTypes";

/**
 * Puts the file's own document back on screen, as it stands. Everything the opened
 * screen held goes with it, the camera included.
 *
 * @param file - What was committed in the opened canvas is already in `outer`; an
 *   edit still open there is lost
 */
export const closeOpenedCanvas = (file: CanvasFileState): CanvasFileState => ({
	...file,
	opened: null,
	awaitedHostHistoryCount: 0,
});
