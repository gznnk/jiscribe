import type { Point } from "@jiscribe/geometry";

import type { Viewport } from "../../rendering/Viewport";
import type { CanvasHandle } from "../handles/CanvasHandle";
import type { CanvasNoticesHandle } from "../handles/useNoticesHandle";
import type { PageScroll } from "./hooks/utils/createPageScroll";
import { calcVisibleWorldRect } from "../utils/camera/calcVisibleWorldRect";

type CreatePageHandleParams = {
	pageScroll: PageScroll;
	/** What the page says now, for telling whether it still does (PageEditor). */
	readVersion: () => object;
	/** The host's `viewOnly`. */
	isViewOnly: boolean;
	/** The notices of the file, which are the same on a page as on a canvas (useNoticesHandle). */
	notices: CanvasNoticesHandle;
};

/**
 * The public handle of a page of text. A coordinate is px from the page's top left
 * corner, and the camera is how far the page is scrolled: it moves down and up alone,
 * at a zoom of 1. A page is read and nothing more: there is nothing to select or to undo
 * on it, and no image or measurement of it is made.
 */
export const createPageHandle = ({
	pageScroll,
	readVersion,
	isViewOnly,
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
			getSelectedIds: () => [],
			select: (ids) => ({ selectedIds: [], ignoredIds: [...new Set(ids)] }),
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
			canUndo: () => false,
			canRedo: () => false,
			undo: () => false,
			redo: () => false,
			mark: () => ({ entry: readVersion() }),
			revertTo: (mark) => mark.entry === readVersion(),
		},
		interaction: {
			getStatus: () => ({
				drag: null,
				openCanvasId: null,
				isInertialScrolling: false,
				editingTextId: null,
				drawingShapeType: null,
				isDrawingPath: false,
				modal: null,
				isPreviewing: isViewOnly,
				isBusy: false,
			}),
		},
		notices,
	};
};
