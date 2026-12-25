import type { CanvasHandle } from "./CanvasHandle";

/**
 * A handle over others that come and go: every call is passed on to the one there is
 * when it is made, so whoever holds this one never holds one that is gone.
 *
 * `CanvasFile` makes one over the handles of its screens: that of the file's own
 * document and that of a canvas object opened over it. The namespaces answer for the
 * screen in sight, but for three: `export`, whose `document` option picks one, the file's
 * own by default; `history`, which is the file's one stack and only asks the screen in
 * sight whether it may move; and `notices`, which belong to no screen. `Canvas` makes the
 * one the host is given, over the handle of the screen it has mounted, which is then both.
 *
 * @param readFileHandle - Gives the handle of the file's own document; asked at every
 *   call
 * @param readShownHandle - Gives the handle of the screen in sight, the same as
 *   `readFileHandle` gives while nothing is opened; asked at every call
 * @returns A handle that stays the same object, its namespaces too, whatever the two
 *   give
 */
export const createCanvasFileHandle = (
	readFileHandle: () => CanvasHandle,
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
				: readFileHandle()
			).export.toSvgString(options),
		capturePng: (options) =>
			(options?.document === "open"
				? readShownHandle()
				: readFileHandle()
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
	// open; moved it is on the file's own one, which is there for the next call even when
	// this one closes the opened canvas.
	history: {
		canUndo: () => readShownHandle().history.canUndo(),
		canRedo: () => readShownHandle().history.canRedo(),
		undo: () =>
			readShownHandle().history.canUndo() && readFileHandle().history.undo(),
		redo: () =>
			readShownHandle().history.canRedo() && readFileHandle().history.redo(),
		mark: () => readFileHandle().history.mark(),
		revertTo: (mark) => {
			const shownHistory = readShownHandle().history;
			return shownHistory.canUndo()
				? readFileHandle().history.revertTo(mark)
				: shownHistory.revertTo(mark);
		},
	},
	interaction: {
		getStatus: () => readShownHandle().interaction.getStatus(),
	},
	notices: {
		show: (notice) => {
			readFileHandle().notices.show(notice);
		},
		clear: (id) => {
			readFileHandle().notices.clear(id);
		},
	},
});
