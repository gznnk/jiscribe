// PROTOTYPE (word mode): one figure of the page taken out as a document of its
// own, to be edited on a plain canvas, and put back as the figure's drawing
// (wordFigurePack). Shortcuts throughout; see wordMode.ts.
import type { CanvasDoc } from "@jiscribe/doc/model/canvas/CanvasDoc";
import { convertFrameToRect } from "@jiscribe/geometry";
import type { Rect } from "@jiscribe/geometry";

import { canvasToDoc, canvasToState } from "../../states/canvas/CanvasMapper";
import type { ObjectState } from "../../states/objects/base/ObjectState";
import {
	type FigureState,
	isFigureState,
} from "../../states/objects/primitives/figure/FigureState";
import {
	readWordFigureCanvas,
	WORD_FIGURE_MARGIN,
	type WordFigureCanvas,
} from "../../states/objects/primitives/figure/wordFigurePack";
import type { CanvasControllerState } from "../CanvasTypes";
import type { ICanvasRegistries } from "../registries/ICanvasRegistries";
import { calcObjectsBoundingBox } from "../utils/calcObjectBoundingBox";

type ConnectorEnds = {
	source?: { owner?: { id?: string } };
	target?: { owner?: { id?: string } };
};

const readEnds = (object: ObjectState): (string | undefined)[] => {
	const ends = object as unknown as ConnectorEnds;
	return [ends.source?.owner?.id, ends.target?.owner?.id];
};

/** The figure's shapes and everything they hold, by id. */
const collectSubtree = (
	objects: Record<string, ObjectState>,
	rootIds: readonly string[],
): Set<string> => {
	const ids = new Set<string>();
	const visit = (id: string) => {
		const object = objects[id];
		if (object === undefined || ids.has(id)) {
			return;
		}
		ids.add(id);
		((object as { childIds?: string[] }).childIds ?? []).forEach(visit);
	};
	rootIds.forEach(visit);
	return ids;
};

/** The root connectors whose two ends both sit inside `inside`. */
const collectInnerConnectors = (
	state: Pick<CanvasControllerState, "objects" | "rootIds">,
	inside: Set<string>,
): string[] =>
	state.rootIds.filter((id) => {
		const object = state.objects[id];
		if (object?.type !== "connector") {
			return false;
		}
		const [source, target] = readEnds(object);
		return (
			source !== undefined &&
			target !== undefined &&
			inside.has(source) &&
			inside.has(target)
		);
	});

/** A figure taken out of the page: what it holds as a document, and where it sits. */
export type WordFigureExtract = {
	/** The figure's drawing, in its own coordinates (see WordFigureCanvas). */
	doc: CanvasDoc;
	/** What of the drawing the page shows (its bounds and margin), or the figure's box when it is empty. */
	frame: Rect;
};

/** The shapes a figure holds as children (an unpacked figure), as a document. */
const extractChildrenDoc = (
	state: Pick<CanvasControllerState, "objects" | "rootIds">,
	figure: FigureState,
	registries: ICanvasRegistries,
): CanvasDoc => {
	const inside = collectSubtree(state.objects, figure.childIds);
	const connectorIds = collectInnerConnectors(state, inside);
	return canvasToDoc(
		{
			objects: state.objects,
			rootIds: [...figure.childIds, ...connectorIds],
			meta: undefined,
			background: undefined,
			view: undefined,
			opaqueObjects: undefined,
		} as never,
		registries.objectMapper as never,
	);
};

/**
 * The figure's drawing: the one it holds (`meta.wordCanvas`), with any shapes it
 * holds as children on top; null when the id is not a figure.
 */
export const extractFigureDoc = (
	state: CanvasControllerState,
	figureId: string,
	registries: ICanvasRegistries,
): WordFigureExtract | null => {
	const figure = state.objects[figureId];
	if (!isFigureState(figure)) {
		return null;
	}
	const packed = readWordFigureCanvas(figure);
	let doc = packed?.doc ?? null;
	if (figure.childIds.length > 0) {
		const childrenDoc = extractChildrenDoc(state, figure, registries);
		doc =
			doc === null
				? childrenDoc
				: { ...doc, root: [...doc.root, ...childrenDoc.root] };
	}
	if (doc === null) {
		doc = { version: 1, root: [] } as unknown as CanvasDoc;
	}
	const bounds =
		packed !== null && figure.childIds.length === 0
			? packed.bounds
			: calcDocBounds(doc, registries);
	const frame =
		bounds === null
			? convertFrameToRect(figure)
			: {
					x: bounds.x - WORD_FIGURE_MARGIN,
					y: bounds.y - WORD_FIGURE_MARGIN,
					width: bounds.width + 2 * WORD_FIGURE_MARGIN,
					height: bounds.height + 2 * WORD_FIGURE_MARGIN,
				};
	return { doc, frame };
};

/** A drawing's bounds in its own coordinates; null when it holds nothing. */
export const calcDocBounds = (
	doc: CanvasDoc,
	registries: ICanvasRegistries,
): Rect | null => {
	const mapped = canvasToState(
		doc,
		registries.objectMapper as never,
		registries.objectContentResizer as never,
	);
	const box = calcObjectsBoundingBox(
		mapped.rootIds,
		mapped.objects,
		registries,
	);
	return box === null
		? null
		: {
				x: box.left,
				y: box.top,
				width: box.right - box.left,
				height: box.bottom - box.top,
			};
};

/**
 * Makes `doc` the figure's drawing (`meta.wordCanvas`): the shapes it held as
 * children, and the connectors between them, go; so do connectors left with an
 * end on a shape that is gone. The page lays the figure out from the drawing
 * (calcWordFigureView). Returns null when the id is not a figure.
 */
export const replaceFigureContents = (
	state: CanvasControllerState,
	figureId: string,
	doc: CanvasDoc,
	registries: ICanvasRegistries,
	select = true,
): CanvasControllerState | null => {
	const packed = packFigure(state, figureId, doc, registries);
	if (packed === null) {
		return null;
	}
	return {
		...packed,
		selection: { objectIds: select ? [figureId] : [], part: null },
		multiSelectGroup: null,
		commitVersion: state.commitVersion + 1,
	};
};

const packFigure = <
	T extends Pick<CanvasControllerState, "objects" | "rootIds">,
>(
	state: T,
	figureId: string,
	doc: CanvasDoc,
	registries: ICanvasRegistries,
): T | null => {
	const figure = state.objects[figureId];
	if (!isFigureState(figure)) {
		return null;
	}
	const objects = { ...state.objects };
	const oldInside = collectSubtree(objects, figure.childIds);
	const oldConnectorIds = new Set(collectInnerConnectors(state, oldInside));
	for (const id of [...oldInside, ...oldConnectorIds]) {
		delete objects[id];
	}
	const wordCanvas: WordFigureCanvas = {
		doc,
		bounds: calcDocBounds(doc, registries),
	};
	objects[figureId] = {
		...figure,
		childIds: [],
		meta: { ...figure.meta, wordCanvas },
	} as unknown as ObjectState;

	// PROTOTYPE: a connector from the drawing to the page cannot be kept.
	const rootIds = state.rootIds.filter((id) => {
		const object = objects[id];
		if (object === undefined) {
			return false;
		}
		if (object.type !== "connector") {
			return true;
		}
		const hanging = readEnds(object).some(
			(end) => end !== undefined && objects[end] === undefined,
		);
		if (hanging) {
			delete objects[id];
		}
		return !hanging;
	});
	return { ...state, objects, rootIds };
};

/**
 * Every figure still holding its shapes as children (a document written before
 * figures held their drawing, or shapes dropped onto one) made to hold them as its
 * drawing; the very state when there is none.
 */
export const packWordFigures = <
	T extends Pick<CanvasControllerState, "objects" | "rootIds">,
>(
	state: T,
	registries: ICanvasRegistries,
): T => {
	let next = state;
	for (const id of Object.keys(state.objects)) {
		const figure = next.objects[id];
		if (!isFigureState(figure) || figure.childIds.length === 0) {
			continue;
		}
		const extracted = extractFigureDoc(
			next as unknown as CanvasControllerState,
			id,
			registries,
		);
		if (extracted !== null) {
			next = packFigure(next, id, extracted.doc, registries) ?? next;
		}
	}
	return next;
};

/** The figure an object is, or sits in (at any depth); null outside every figure. */
export const findEnclosingFigureId = (
	objects: Record<string, ObjectState>,
	objectId: string | undefined,
): string | null => {
	let id = objectId;
	while (id !== undefined) {
		const object = objects[id];
		if (object === undefined) {
			return null;
		}
		if (isFigureState(object)) {
			return id;
		}
		id = object.parentId;
	}
	return null;
};

/** The figure of a flow under a world point; null when the point is in none. */
export const findFigureAtPoint = (
	objects: Record<string, ObjectState>,
	flowId: string,
	point: { x: number; y: number },
): string | null => {
	const flow = objects[flowId] as { childIds?: string[] } | undefined;
	for (const childId of flow?.childIds ?? []) {
		const child = objects[childId];
		if (!isFigureState(child)) {
			continue;
		}
		const rect = convertFrameToRect(child);
		if (
			point.x >= rect.x &&
			point.x <= rect.x + rect.width &&
			point.y >= rect.y &&
			point.y <= rect.y + rect.height
		) {
			return childId;
		}
	}
	return null;
};

/**
 * Opens a figure on a canvas of its own. The page does the opening: it puts
 * `__jiscribeWordOpenFigure` on the window.
 */
export const openWordFigure = (figureId: string): void =>
	(
		globalThis as { __jiscribeWordOpenFigure?: (figureId: string) => void }
	).__jiscribeWordOpenFigure?.(figureId);

/**
 * Makes a figure's drawing editable in place, the click that did it landing
 * again at `client` (screen px). The page does it: it puts
 * `__jiscribeWordInlineFigure` on the window.
 */
export const enterWordInlineFigure = (
	figureId: string,
	client: { x: number; y: number },
): void =>
	(
		globalThis as {
			__jiscribeWordInlineFigure?: (
				figureId: string,
				client: { x: number; y: number },
			) => void;
		}
	).__jiscribeWordInlineFigure?.(figureId, client);
