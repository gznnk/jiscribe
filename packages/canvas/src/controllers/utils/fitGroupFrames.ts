import type { Point } from "@jiscribe/geometry";

import type { ObjectState } from "../../states/objects/base/ObjectState";
import { isGroupState } from "../../states/objects/primitives/group/GroupState";
import type { CanvasControllerState } from "../CanvasTypes";
import {
	collectCowChangedKeys,
	copyObjectsRecord,
	createCowObjects,
	isCowObjects,
} from "./cowObjects";
import { countGroupDepth } from "./tree/countGroupDepth";
import { updateGroupBounds } from "./updateGroupBounds";

/**
 * The groups whose frame the change from `previousObjects` to `objects` can
 * have moved, each with every group above it: the ancestors of an object
 * rewritten or added, a group whose `childIds` was replaced or that is new, and
 * the group an object removed or moved to another parent left (its previous
 * parent, or the nearest of that one's previous ancestors `objects` still
 * holds).
 */
const collectGroupIdsToFit = (
	objects: Record<string, ObjectState>,
	previousObjects: Record<string, ObjectState>,
): Set<string> => {
	const groupIds = new Set<string>();
	const addWithAncestors = (groupId: string | undefined): void => {
		for (
			let id = groupId;
			id !== undefined && !groupIds.has(id) && isGroupState(objects[id]);
			id = objects[id].parentId
		) {
			groupIds.add(id);
		}
	};
	const collectIfChanged = (id: string): void => {
		const object = objects[id];
		const previousObject = previousObjects[id];
		if (object === previousObject) {
			return;
		}
		if (object !== undefined) {
			addWithAncestors(object.parentId);
			if (
				isGroupState(object) &&
				(!isGroupState(previousObject) ||
					previousObject.childIds !== object.childIds)
			) {
				addWithAncestors(id);
			}
		}
		if (
			previousObject !== undefined &&
			previousObject.parentId !== object?.parentId
		) {
			let leftParentId = previousObject.parentId;
			while (
				leftParentId !== undefined &&
				objects[leftParentId] === undefined
			) {
				leftParentId = previousObjects[leftParentId]?.parentId;
			}
			addWithAncestors(leftParentId);
		}
	};
	// While a drag holds the map as a copy-on-write view, every untouched id is
	// the same reference in both maps, so only the overlay is read.
	const changedIds = collectCowChangedKeys(objects, previousObjects);
	if (changedIds) {
		changedIds.forEach(collectIfChanged);
	} else {
		Object.keys(objects).forEach(collectIfChanged);
		for (const id of Object.keys(previousObjects)) {
			if (objects[id] === undefined) {
				collectIfChanged(id);
			}
		}
	}
	return groupIds;
};

/**
 * Fits the frame of every group the change from `previousObjects` reaches to
 * the children it holds now (calculateGroupOrientedBounds), innermost first:
 * the groups above an object rewritten, added, removed or moved to another
 * parent, and a group whose members changed (collectGroupIdsToFit). A group
 * whose frame already holds the fitted numbers is left as the same object.
 *
 * @param state - The state whose group frames are fitted; only `objects` is
 *   read, so the fields of a document alone serve as well
 * @param previousObjects - The objects to compare against; `state.objects`
 *   itself returns `state` unchanged
 * @returns `state` itself when no frame moved; otherwise a state whose
 *   `objects` is a copy-on-write view when `state.objects` was one, and a plain
 *   Record otherwise
 */
export const fitGroupFrames = <
	TState extends Pick<CanvasControllerState, "objects">,
>(
	state: TState,
	previousObjects: Record<string, ObjectState>,
): TState => {
	const { objects } = state;
	if (objects === previousObjects) {
		return state;
	}
	const groupIds = collectGroupIdsToFit(objects, previousObjects);
	if (groupIds.size === 0) {
		return state;
	}
	const depthById = new Map(
		[...groupIds].map((id) => [id, countGroupDepth(id, objects)]),
	);
	const innermostFirstIds = [...groupIds].sort(
		(leftId, rightId) =>
			(depthById.get(rightId) ?? 0) - (depthById.get(leftId) ?? 0),
	);

	// Leaf points are read from `objects` and no leaf is written here, so a
	// deeper group's points stay valid for its ancestors.
	const pointCache = new Map<string, Point[]>();
	let fittedObjects: Record<string, ObjectState> | null = null;
	for (const groupId of innermostFirstIds) {
		const fittedGroup = updateGroupBounds(objects, groupId, pointCache);
		if (fittedGroup === undefined || fittedGroup === objects[groupId]) {
			continue;
		}
		// A view stays a view, so the passes after this one can still narrow
		// their scan to the written ids (collectCowChangedKeys); whoever handed
		// it over flattens it.
		fittedObjects ??= isCowObjects(objects)
			? createCowObjects(objects)
			: copyObjectsRecord(objects);
		fittedObjects[groupId] = fittedGroup;
	}
	return fittedObjects ? { ...state, objects: fittedObjects } : state;
};
