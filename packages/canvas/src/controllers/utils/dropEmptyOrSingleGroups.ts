import { collectCowChangedKeys, copyObjectsRecord } from "./cowObjects";
import type { ConnectorRouteRegistries } from "./VisualExtentRegistries";
import type { ObjectState } from "../../states/objects/base/ObjectState";
import {
	isGroupState,
	type GroupState,
} from "../../states/objects/primitives/group/GroupState";
import type { CanvasControllerState } from "../CanvasTypes";
import { createMultiSelectGroup } from "../selection/readers/createMultiSelectGroup";
import type { SettleStep } from "../settle/SettleStepTypes";

/** How many levels of groups hold `objectId` in `objects`; 0 at the root. */
const countGroupDepth = (
	objectId: string,
	objects: Record<string, ObjectState>,
): number => {
	let depth = 0;
	let parentId = objects[objectId]?.parentId;
	while (parentId !== undefined) {
		depth += 1;
		parentId = objects[parentId]?.parentId;
	}
	return depth;
};

/**
 * The groups whose members changed in the transition (a `childIds` other than
 * the previous state's, or a group the previous state did not hold) and that are
 * left with fewer than two, innermost first.
 */
const collectChangedGroupIdsBelowTwoMembers = (
	state: CanvasControllerState,
	previousState: CanvasControllerState,
): string[] => {
	const groupIdsBelowTwoMembers: string[] = [];
	const collectIfBelowTwoMembers = (id: string): void => {
		const object = state.objects[id];
		if (!isGroupState(object) || object.childIds.length >= 2) {
			return;
		}
		const previousObject = previousState.objects[id];
		if (
			isGroupState(previousObject) &&
			previousObject.childIds === object.childIds
		) {
			return;
		}
		groupIdsBelowTwoMembers.push(id);
	};
	// While a drag holds the map as a copy-on-write view, every untouched id is
	// the same reference in both maps, so only the overlay is read.
	const changedIds = collectCowChangedKeys(
		state.objects,
		previousState.objects,
	);
	if (changedIds) {
		changedIds.forEach(collectIfBelowTwoMembers);
	} else {
		Object.keys(state.objects).forEach(collectIfBelowTwoMembers);
	}
	const depthById = new Map(
		groupIdsBelowTwoMembers.map((id) => [
			id,
			countGroupDepth(id, state.objects),
		]),
	);
	return groupIdsBelowTwoMembers.sort(
		(leftId, rightId) =>
			(depthById.get(rightId) ?? 0) - (depthById.get(leftId) ?? 0),
	);
};

/**
 * Removes every group the transition left with no member and dissolves every
 * one it left with a single member, which takes the group's place in its
 * container (the parent's `childIds`, or `rootIds`) with its `parentId` set to
 * the group's parent. A rotated group is dissolved the same way; the group's own
 * `meta`, rotation, flips and aspect lock go with it.
 *
 * Only the groups whose `childIds` the transition replaced, and the ones it
 * added, are looked at, so a group loaded holding one member stays until an
 * edit changes what it holds. A container this rewrites is looked at again, so
 * nested groups settle from the inside out until none is left holding fewer
 * than two. Group frames are left as they are: removing an empty group, or
 * putting a group's one member in its place, changes no leaf a frame is
 * measured from (calculateGroupOrientedBounds).
 *
 * The selection follows: a dissolved group's id is replaced by its member's, a
 * removed group's id is dropped, duplicates keep their first place, and when
 * the ids changed the part pick is dropped and the multi-select frame rebuilt.
 *
 * @param state - The transition's result
 * @param previousState - The state to compare `childIds` against; passing
 *   `state` itself returns it unchanged
 * @param registries - What the multi-select frame resolves a selected
 *   connector's route through (createMultiSelectGroup)
 * @returns `state` itself when the transition changed the members of no group
 *   it left with fewer than two
 */
export const dropEmptyOrSingleGroups = (
	state: CanvasControllerState,
	previousState: CanvasControllerState,
	registries: ConnectorRouteRegistries,
): CanvasControllerState => {
	if (state.objects === previousState.objects) {
		return state;
	}
	const groupIdsBelowTwoMembers = collectChangedGroupIdsBelowTwoMembers(
		state,
		previousState,
	);
	if (groupIdsBelowTwoMembers.length === 0) {
		return state;
	}

	// A view cannot delete a key, so the map is copied whatever it was.
	const objects = copyObjectsRecord(state.objects);
	let rootIds = state.rootIds;
	/** Each dissolved group's id → the member that took its place. */
	const successorIds = new Map<string, string>();
	const removedIds = new Set<string>();
	const pendingIds = new Set(groupIdsBelowTwoMembers);

	const replaceInContainer = (
		groupId: string,
		parentId: string | undefined,
		replacementIds: readonly string[],
	): void => {
		const replace = (ids: readonly string[]): string[] =>
			ids.flatMap((id) => (id === groupId ? replacementIds : [id]));
		if (parentId === undefined) {
			rootIds = replace(rootIds);
			return;
		}
		const parent = objects[parentId];
		if (!isGroupState(parent)) {
			return;
		}
		objects[parentId] = {
			...parent,
			childIds: replace(parent.childIds),
		} as GroupState;
		pendingIds.add(parentId);
	};

	for (const groupId of pendingIds) {
		pendingIds.delete(groupId);
		const group = objects[groupId];
		if (!isGroupState(group) || group.childIds.length >= 2) {
			continue;
		}
		const { parentId } = group;
		delete objects[groupId];
		if (group.childIds.length === 0) {
			removedIds.add(groupId);
			replaceInContainer(groupId, parentId, []);
			continue;
		}
		const memberId = group.childIds[0];
		objects[memberId] = { ...objects[memberId], parentId };
		successorIds.set(groupId, memberId);
		replaceInContainer(groupId, parentId, [memberId]);
	}

	return {
		...state,
		objects,
		rootIds,
		...followSelection(state, objects, successorIds, removedIds, registries),
	};
};

/**
 * The selection fields after groups were removed and dissolved: `state`'s own
 * when none of the selected ids was among them.
 */
const followSelection = (
	state: CanvasControllerState,
	objects: Record<string, ObjectState>,
	successorIds: ReadonlyMap<string, string>,
	removedIds: ReadonlySet<string>,
	registries: ConnectorRouteRegistries,
): Pick<CanvasControllerState, "selection" | "multiSelectGroup"> => {
	const { selection, multiSelectGroup } = state;
	const resolveSelectedId = (id: string): string | undefined => {
		let resolvedId = id;
		for (
			let successorId = successorIds.get(resolvedId);
			successorId !== undefined;
			successorId = successorIds.get(resolvedId)
		) {
			resolvedId = successorId;
		}
		return removedIds.has(resolvedId) ? undefined : resolvedId;
	};
	const followedIds = [
		...new Set(
			selection.objectIds.flatMap((id) => resolveSelectedId(id) ?? []),
		),
	];
	if (
		followedIds.length === selection.objectIds.length &&
		followedIds.every((id, index) => id === selection.objectIds[index])
	) {
		return { selection, multiSelectGroup };
	}
	return {
		// A part pick hangs off the sole selected object, which has just changed.
		selection: { objectIds: followedIds, part: null },
		multiSelectGroup: createMultiSelectGroup(
			followedIds,
			objects,
			registries,
			multiSelectGroup,
		),
	};
};

/**
 * The group type's `"structure"` settle step (its `settleSteps`): removes the
 * groups an edit emptied and dissolves the ones it left with one member
 * (dropEmptyOrSingleGroups).
 *
 * Not on a transition that adopted a history entry whole (undo, redo, revert):
 * a group holding one member there is part of what was recorded, and dissolving
 * it would put the canvas apart from the entry it saves. Told apart by
 * `history.present` having moved, which only adoption does before the reducer
 * records the transition, after the settling (recordHistoryIfNeeded).
 */
export const groupStructureSettleStep: SettleStep = {
	kind: "structure",
	settle: (state, { previousState, registries }) =>
		state.history.present !== previousState.history.present
			? state
			: dropEmptyOrSingleGroups(state, previousState, registries),
};
