import type { Point } from "@jiscribe/geometry";

import type { Viewport } from "../../rendering/Viewport";
import type { CanvasHandle } from "../handles/CanvasHandle";
import type { CanvasNoticesHandle } from "../handles/useNoticesHandle";
import type { PageEditor } from "./editor/createPageEditor";
import type { PageScroll } from "./hooks/utils/createPageScroll";
import { calcVisibleWorldRect } from "../utils/camera/calcVisibleWorldRect";

type CreatePageHandleParams = {
	pageScroll: PageScroll;
	/** Gives the page on screen. */
	readEditor: () => PageEditor;
	/** The host's `viewOnly`. */
	isViewOnly: boolean;
	/** Whether the shortcut help is on screen. */
	isHelpOpen: boolean;
	/** The notices of the file, which are the same on a page as on a canvas (useNoticesHandle). */
	notices: CanvasNoticesHandle;
};

/**
 * The public handle of a page of text. A coordinate is px from the page's top left
 * corner, and the camera is how far the page is scrolled: it moves down and up alone,
 * at a zoom of 1. The history and the selection are the page's own (PageEditor). No image
 * or measurement of a page is made.
 */
export const createPageHandle = ({
	pageScroll,
	readEditor,
	isViewOnly,
	isHelpOpen,
	notices,
}: CreatePageHandleParams): CanvasHandle => {
	const readViewport = (): Viewport => {
		const element = pageScroll.readElement();
		return {
			minX: 0,
			minY: element?.scrollTop ?? 0,
			width: element?.clientWidth ?? 0,
			height: element?.clientHeight ?? 0,
			zoom: 1,
		};
	};

	/** Where the page's top left corner is on screen, above the frame once it is scrolled. */
	const readClientOrigin = (): Point | null => {
		const element = pageScroll.readElement();
		if (element === null) {
			return null;
		}
		const { left, top } = element.getBoundingClientRect();
		return { x: left, y: top - element.scrollTop };
	};

	return {
		viewport: {
			setViewport: ({ minY }) => {
				pageScroll.scrollTo(minY);
			},
			getViewport: readViewport,
			centerOn: ({ y }) => {
				pageScroll.scrollTo(y - readViewport().height / 2);
				const { minX, minY, zoom } = readViewport();
				return { minX, minY, zoom };
			},
			fitToContent: () => null,
			fitToSelection: () => null,
			fitToRect: () => null,
			getVisibleWorldRect: () => calcVisibleWorldRect(readViewport()),
			toWorld: (clientPoint) => {
				const origin = readClientOrigin();
				return (
					origin && { x: clientPoint.x - origin.x, y: clientPoint.y - origin.y }
				);
			},
			toClient: (worldPoint) => {
				const origin = readClientOrigin();
				return (
					origin && { x: worldPoint.x + origin.x, y: worldPoint.y + origin.y }
				);
			},
		},
		selection: {
			getSelectedIds: () => readEditor().readSelectedIds(),
			select: (ids) => {
				const editor = readEditor();
				const ignoredIds = editor.select(ids);
				return { selectedIds: editor.readSelectedIds(), ignoredIds };
			},
		},
		export: {
			toSvgString: () => Promise.resolve(null),
			capturePng: () => Promise.resolve(null),
		},
		measure: {
			visualBounds: () => null,
			textSlot: () => null,
			connectorPath: () => null,
			findOverlaps: () => [],
			hitTest: () => [],
		},
		history: {
			canUndo: () => readEditor().canStepHistory("undo"),
			canRedo: () => readEditor().canStepHistory("redo"),
			undo: () => readEditor().stepHistory("undo"),
			redo: () => readEditor().stepHistory("redo"),
			mark: () => ({ entry: readEditor().readVersion() }),
			revertTo: (mark) => readEditor().revertTo(mark.entry),
		},
		interaction: {
			getStatus: () => ({
				drag: null,
				openCanvasId: null,
				isInertialScrolling: false,
				editingTextId: readEditor().readComposedId(),
				drawingShapeType: null,
				isDrawingPath: false,
				modal: isHelpOpen ? "shortcutHelp" : null,
				isPreviewing: isViewOnly,
				isBusy: false,
			}),
		},
		notices,
	};
};
