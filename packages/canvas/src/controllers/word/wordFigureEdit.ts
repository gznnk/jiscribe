// PROTOTYPE (word mode): one figure of the page taken out as a document of its
// own, to be edited on a plain canvas, and its contents put back. Shortcuts
// throughout; see wordMode.ts.
import type { CanvasDoc } from "@jiscribe/doc/model/canvas/CanvasDoc";
import { FIGURE_MIN_HEIGHT } from "@jiscribe/doc/model/objects/primitives/FigureDoc";
import { convertFrameToRect, convertRectToFrame } from "@jiscribe/geometry";
import type { Rect } from "@jiscribe/geometry";

import { canvasToDoc, canvasToState } from "../../states/canvas/CanvasMapper";
import type { ObjectState } from "../../states/objects/base/ObjectState";
import { isFigureState } from "../../states/objects/primitives/figure/FigureState";
import type { CanvasControllerState } from "../CanvasTypes";
import type { ICanvasRegistries } from "../registries/ICanvasRegistries";
import { calcObjectsBoundingBox } from "../utils/calcObjectBoundingBox";

/** Space kept below the lowest shape when a figure is fitted to what it holds, in px. */
const FIGURE_BOTTOM_MARGIN = 16;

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
	/** The figure's shapes and the connectors between them, in world coordinates. */
	doc: CanvasDoc;
	/** The figure's box in the same coordinates. */
	frame: Rect;
};

/**
 * The figure's shapes, and the connectors whose two ends are both among them,
 * as a document of their own; null when the id is not a figure.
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
	const inside = collectSubtree(state.objects, figure.childIds);
	const connectorIds = collectInnerConnectors(state, inside);
	const doc = canvasToDoc(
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
	return { doc, frame: convertFrameToRect(figure) };
};

/**
 * Puts `doc` (as `extractFigureDoc` gave it out, then edited) back as the
 * figure's contents, and fits the figure's height to them. Connectors with an
 * end outside the figure are left as they are, and dropped when the shape they
 * ended on is gone. Returns null when the id is not a figure.
 */
export const replaceFigureContents = (
	state: CanvasControllerState,
	figureId: string,
	doc: CanvasDoc,
	registries: ICanvasRegistries,
): CanvasControllerState | null => {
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

	const mapped = canvasToState(
		doc,
		registries.objectMapper as never,
		registries.objectContentResizer as never,
	);
	const childIds: string[] = [];
	const connectorIds: string[] = [];
	for (const id of mapped.rootIds) {
		const object = mapped.objects[id];
		if (object?.type === "connector") {
			connectorIds.push(id);
		} else {
			childIds.push(id);
		}
	}
	Object.assign(objects, mapped.objects);
	for (const id of childIds) {
		objects[id] = { ...objects[id], parentId: figureId } as ObjectState;
	}

	// The figure keeps its top and width; its height follows the lowest shape.
	// PROTOTYPE: shapes above the top or past the width are left where they are.
	const rect = convertFrameToRect(figure);
	const bounds = calcObjectsBoundingBox(childIds, objects, registries);
	const height =
		bounds === null
			? rect.height
			: Math.max(
					FIGURE_MIN_HEIGHT,
					Math.ceil(bounds.bottom - rect.y + FIGURE_BOTTOM_MARGIN),
				);
	objects[figureId] = {
		...figure,
		...convertRectToFrame({ ...rect, height }),
		childIds,
	} as ObjectState;

	// Outer connectors whose end inside the figure is gone go with it.
	const rootIds = [
		...state.rootIds.filter((id) => !oldConnectorIds.has(id)),
		...connectorIds,
	].filter((id) => {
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

	return {
		...state,
		objects,
		rootIds,
		selection: { objectIds: [figureId], part: null },
		multiSelectGroup: null,
		commitVersion: state.commitVersion + 1,
	};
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
