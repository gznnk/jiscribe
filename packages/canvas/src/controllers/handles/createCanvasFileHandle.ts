import type { CanvasHandle } from "./CanvasHandle";

/**
 * The handle `<Canvas>` gives its host, over the ones its screens have: that of the
 * file's own document, which lives as long as the canvas, and that of a canvas object
 * opened over it. The namespaces answer for the screen in sight, but for three: `export`,
 * whose `document` option picks one, the file's own by default; `history`, which is
 * the file's one stack and only asks the screen in sight whether it may move; and
 * `notices`, which belong to no screen.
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
	viewport: {
		setViewport: (camera) => {
			readShownHandle().viewport.setViewport(camera);
		},
		getViewport: () => readShownHandle().viewport.getViewport(),
		centerOn: (point, options) =>
			readShownHandle().viewport.centerOn(point, options),
		fitToContent: (options) => readShownHandle().viewport.fitToContent(options),
		fitToSelection: (options) =>
			readShownHandle().viewport.fitToSelection(options),
		fitToRect: (rect, options) =>
			readShownHandle().viewport.fitToRect(rect, options),
		getVisibleWorldRect: () => readShownHandle().viewport.getVisibleWorldRect(),
		toWorld: (clientPoint) => readShownHandle().viewport.toWorld(clientPoint),
		toClient: (worldPoint) => readShownHandle().viewport.toClient(worldPoint),
	},
	selection: {
		getSelectedIds: () => readShownHandle().selection.getSelectedIds(),
		select: (ids) => readShownHandle().selection.select(ids),
	},
	export: {
		toSvgString: (options) =>
			(options?.document === "open"
				? readShownHandle()
				: outerHandle
			).export.toSvgString(options),
		capturePng: (options) =>
			(options?.document === "open"
				? readShownHandle()
				: outerHandle
			).export.capturePng(options),
	},
	measure: {
		visualBounds: (ids) => readShownHandle().measure.visualBounds(ids),
		textSlot: (id, slotId) => readShownHandle().measure.textSlot(id, slotId),
		connectorPath: (id) => readShownHandle().measure.connectorPath(id),
		findOverlaps: (ids) => readShownHandle().measure.findOverlaps(ids),
		hitTest: (target, options) =>
			readShownHandle().measure.hitTest(target, options),
	},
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
	notices: outerHandle.notices,
});
