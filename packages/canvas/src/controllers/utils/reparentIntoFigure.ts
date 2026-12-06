import {
	copyObjectsRecord,
	createCowObjects,
	isCowObjects,
} from "./cowObjects";
import { sortObjectIdsByZOrder } from "./sortObjectIdsByZOrder";
import type { ObjectState } from "../../states/objects/base/ObjectState";
import {
	type FigureState,
	isFigureState,
} from "../../states/objects/primitives/figure/FigureState";
import type { CanvasControllerState } from "../CanvasTypes";

/** The figure an object sits directly in, or null when it sits at the root. */
const readFigureHolderId = (
	object: ObjectState,
	objects: Readonly<Record<string, ObjectState>>,
): string | null =>
	object.parentId !== undefined && isFigureState(objects[object.parentId])
		? object.parentId
		: null;

/**
 * Puts objects into a figure, or at the top level, each keeping its world place:
 * rewrites their `parentId`, takes them out of the `childIds` / `rootIds` that held
 * them and appends them to the target's, in their back-to-front order before the
 * move (sortObjectIdsByZOrder), so they are drawn on top of what it holds. One
 * already in the target keeps its place. The one place a drop writes this; the
 * caller commits.
 *
 * Never writes into the map it is given: a copy-on-write view is written through a
 * new view over it (createCowObjects), so the settling's narrowing to written ids
 * keeps working, and a plain record is copied.
 *
 * @param state - The state the objects are read in
 * @param ids - Objects sitting directly at the root or directly in a figure, of a
 *   type that may go into a figure (collectFigureDropIds); the caller checks this
 * @param targetFigureId - The figure to put them in, or null for the top level
 * @returns `state` itself when every id already sits in the target
 */
export const reparentIntoFigure = (
	state: CanvasControllerState,
	ids: readonly string[],
	targetFigureId: string | null,
): CanvasControllerState => {
	const srcObjects = state.objects;
	const movingIds = sortObjectIdsByZOrder(
		ids.filter(
			(id) => readFigureHolderId(srcObjects[id], srcObjects) !== targetFigureId,
		),
		srcObjects,
		state.rootIds,
	);
	if (movingIds.length === 0) {
		return state;
	}

	const movingIdSet = new Set(movingIds);
	const objects = isCowObjects(srcObjects)
		? createCowObjects(srcObjects)
		: copyObjectsRecord(srcObjects);
	const leftFigureIds = new Set<string>();
	for (const id of movingIds) {
		const holderId = readFigureHolderId(srcObjects[id], srcObjects);
		if (holderId !== null) {
			leftFigureIds.add(holderId);
		}
		objects[id] = { ...srcObjects[id], parentId: targetFigureId ?? undefined };
	}
	for (const figureId of leftFigureIds) {
		const figure = srcObjects[figureId] as FigureState;
		objects[figureId] = {
			...figure,
			childIds: figure.childIds.filter((id) => !movingIdSet.has(id)),
		} as FigureState;
	}

	const rootIds = state.rootIds.filter((id) => !movingIdSet.has(id));
	if (targetFigureId === null) {
		rootIds.push(...movingIds);
	} else {
		const target = objects[targetFigureId] as FigureState;
		objects[targetFigureId] = {
			...target,
			childIds: [...target.childIds, ...movingIds],
		} as FigureState;
	}

	return { ...state, objects, rootIds };
};
