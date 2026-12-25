import { describe, expect, it } from "vitest";

import { createPageHandle } from "../createPageHandle";
import { createPageScroll } from "../hooks/utils/createPageScroll";

const FRAME = { left: 100, top: 50, clientWidth: 800, clientHeight: 600 };

/** The element a page 2000px long scrolls in, as far as the handle reads it. */
const createScroller = (): HTMLElement => {
	let scrollTop = 0;
	return {
		clientWidth: FRAME.clientWidth,
		clientHeight: FRAME.clientHeight,
		get scrollTop() {
			return scrollTop;
		},
		set scrollTop(top: number) {
			scrollTop = Math.min(Math.max(top, 0), 2000 - FRAME.clientHeight);
		},
		getBoundingClientRect: () => ({ left: FRAME.left, top: FRAME.top }),
	} as HTMLElement;
};

const createHandle = ({ isViewOnly = false } = {}) => {
	const scroller = createScroller();
	let version = {};
	const notices = { show: () => {}, clear: () => {} };
	return {
		scroller,
		handle: createPageHandle({
			pageScroll: createPageScroll(() => scroller, 0),
			readVersion: () => version,
			isViewOnly,
			notices,
		}),
		changePage: () => {
			version = {};
		},
	};
};

describe("createPageHandle: viewport", () => {
	it("answers with how far the page is scrolled and the size of the frame", () => {
		const { scroller, handle } = createHandle();
		scroller.scrollTop = 250;
		expect(handle.viewport.getViewport()).toEqual({
			minX: 0,
			minY: 250,
			width: 800,
			height: 600,
			zoom: 1,
		});
		expect(handle.viewport.getVisibleWorldRect()).toEqual({
			x: 0,
			y: 250,
			width: 800,
			height: 600,
		});
	});

	it("scrolls down and up alone, as far as the page goes", () => {
		const { scroller, handle } = createHandle();
		handle.viewport.setViewport({ minX: 300, minY: 400, zoom: 3 });
		expect(scroller.scrollTop).toBe(400);
		expect(handle.viewport.getViewport()).toMatchObject({ minX: 0, zoom: 1 });

		handle.viewport.setViewport({ minX: 0, minY: 9999, zoom: 1 });
		expect(scroller.scrollTop).toBe(1400);
	});

	it("puts the height of a point in the middle, answering with where the page came to stand", () => {
		const { scroller, handle } = createHandle();
		expect(handle.viewport.centerOn({ x: 40, y: 1000 })).toEqual({
			minX: 0,
			minY: 700,
			zoom: 1,
		});
		expect(scroller.scrollTop).toBe(700);
		expect(handle.viewport.centerOn({ x: 0, y: 10 })).toMatchObject({
			minY: 0,
		});
	});

	it("fits nothing", () => {
		const { scroller, handle } = createHandle();
		scroller.scrollTop = 250;
		expect(handle.viewport.fitToContent()).toBeNull();
		expect(handle.viewport.fitToSelection()).toBeNull();
		expect(
			handle.viewport.fitToRect({ x: 0, y: 900, width: 10, height: 10 }),
		).toBeNull();
		expect(scroller.scrollTop).toBe(250);
	});

	it("counts a point from the top left corner of the page", () => {
		const { scroller, handle } = createHandle();
		scroller.scrollTop = 250;
		expect(handle.viewport.toWorld({ x: 140, y: 60 })).toEqual({
			x: 40,
			y: 260,
		});
		expect(handle.viewport.toClient({ x: 40, y: 260 })).toEqual({
			x: 140,
			y: 60,
		});
	});
});

describe("createPageHandle: the rest", () => {
	it("selects nothing and says so of every id asked for", () => {
		const { selection } = createHandle().handle;
		expect(selection.select(["p1", "p2", "p1"])).toEqual({
			selectedIds: [],
			ignoredIds: ["p1", "p2"],
		});
		expect(selection.getSelectedIds()).toEqual([]);
	});

	it("draws and measures nothing", async () => {
		const { export: exporter, measure } = createHandle().handle;
		await expect(exporter.toSvgString()).resolves.toBeNull();
		await expect(exporter.capturePng()).resolves.toBeNull();
		expect(measure.visualBounds(["p1"])).toBeNull();
		expect(measure.textSlot("p1")).toBeNull();
		expect(measure.connectorPath("p1")).toBeNull();
		expect(measure.findOverlaps()).toEqual([]);
		expect(measure.hitTest({ x: 0, y: 0 })).toEqual([]);
	});

	it("has nothing to undo, and reaches a mark only while the page is still at it", () => {
		const { handle, changePage } = createHandle();
		const { history } = handle;
		expect(history.canUndo()).toBe(false);
		expect(history.canRedo()).toBe(false);
		expect(history.undo()).toBe(false);
		expect(history.redo()).toBe(false);

		const mark = history.mark();
		expect(history.revertTo(mark)).toBe(true);
		changePage();
		expect(history.revertTo(mark)).toBe(false);
	});

	it.each([true, false])(
		"reports viewOnly=%s as isPreviewing, and nothing else going on",
		(isViewOnly) => {
			const { interaction } = createHandle({ isViewOnly }).handle;
			expect(interaction.getStatus()).toEqual({
				drag: null,
				openCanvasId: null,
				isInertialScrolling: false,
				editingTextId: null,
				drawingShapeType: null,
				isDrawingPath: false,
				modal: null,
				isPreviewing: isViewOnly,
				isBusy: false,
			});
		},
	);
});
