/**
 * Refuses an image while editing is paused. Call it last, right before the `src` is
 * handed to the canvas: an image placed while commits are refused would show there
 * and never reach the file.
 *
 * @param isEditingPaused - reads the pause as it is now
 */
export function throwIfEditingPaused(isEditingPaused: () => boolean): void {
	if (isEditingPaused()) {
		throw new Error("Editing is paused until the document's text parses");
	}
}
