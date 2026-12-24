import type { CanvasHandle } from "./CanvasHandle";

/**
 * The handle `<Canvas>` gives its host, over the ones its screens have: that of the
 * file's own document, which lives as long as the canvas, and that of a canvas object
 * opened over it. `history` and `interaction` answer for the screen in sight; the rest
 * is the file's own document's, whatever is opened.
 *
 * @param outerHandle - The handle of the file's own document
 * @param readShownHandle - Gives the handle of the screen in sight, `outerHandle` while
 *   nothing is opened; asked at every call
 * @returns A handle that stays the same object, its namespaces too, across openings
 */
export const createCanvasFileHandle = (
	outerHandle: CanvasHandle,
	readShownHandle: () => CanvasHandle,
): CanvasHandle => ({
	...outerHandle,
	// Whether the history may move is up to the screen in sight, which may have a text
	// open; moved it is on the outer one, which is there for the next call even when
	// this one closes the opened canvas.
	history: {
		canUndo: () => readShownHandle().history.canUndo(),
		canRedo: () => readShownHandle().history.canRedo(),
		undo: () =>
			readShownHandle().history.canUndo() && outerHandle.history.undo(),
		redo: () =>
			readShownHandle().history.canRedo() && outerHandle.history.redo(),
		mark: () => outerHandle.history.mark(),
		revertTo: (mark) => {
			const shownHistory = readShownHandle().history;
			return shownHistory.canUndo()
				? outerHandle.history.revertTo(mark)
				: shownHistory.revertTo(mark);
		},
	},
	interaction: {
		getStatus: () => readShownHandle().interaction.getStatus(),
	},
});
