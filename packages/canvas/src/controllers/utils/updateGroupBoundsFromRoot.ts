import {
	copyObjectsRecord,
	createCowObjects,
	isCowObjects,
} from "./cowObjects";
import { updateGroupBounds } from "./updateGroupBounds";
import type { ObjectState } from "../../states/objects/base/ObjectState";
import { isFlowState } from "../../states/objects/primitives/flow/FlowState";
import type { GroupState } from "../../states/objects/primitives/group/GroupState";
import type { CanvasControllerState } from "../CanvasTypes";

/**
 * Finds the root group of the given group and updates all group bounds
 * in the subtree from root downward (children first, then parent).
 *
 * @param state - Current canvas controller state with updated object positions
 * @param groupId - ID of the group whose root subtree should be updated
 * @returns Updated canvas controller state with recalculated group bounds; a copy-on-write view stays one (see updateGroupBoundsFromRoots)
 */
export function updateGroupBoundsFromRoot(
	state: CanvasControllerState,
	groupId: string,
): CanvasControllerState {
	return updateGroupBoundsFromRoots(state, [groupId]);
}

/**
 * Batch version of updateGroupBoundsFromRoot: resolves each group to its root,
 * dedupes the roots, and updates all their subtrees on a single writable
 * objects map. Use this over calling the single version in a loop, which would
 * clone the whole objects map once per group (issue #160).
 *
 * @param state - Current canvas controller state with updated object positions
 * @param groupIds - IDs of the groups whose root subtrees should be updated;
 *   read only, so a caller may hand over its own `selection.objectIds`
 * @returns Updated canvas controller state with recalculated group bounds; its `objects` is a copy-on-write view when `state.objects` was one, and a plain Record otherwise
 */
export function updateGroupBoundsFromRoots(
	state: CanvasControllerState,
	groupIds: readonly string[],
): CanvasControllerState {
	const rootGroupIds = new Set<string>();
	for (const groupId of groupIds) {
		const rootGroupId = findRootGroupId(state.objects, groupId);
		if (rootGroupId) {
			rootGroupIds.add(rootGroupId);
		}
	}
	if (rootGroupIds.size === 0) {
		return state;
	}

	// A view stays a view (as in updateAffectedGroupBounds): a vertex or transform
	// dragEnd and a TRANSFORM_PROPERTY_UPDATE preview hand one over, and copying it
	// would cost O(all objects) per preview step and leave the content re-measure
	// nothing to narrow its scan to (collectCowChangedKeys). handleGesture and the
	// reducer flatten it. A plain Record is copied, so the commands and paste,
	// which hand over one, get one back.
	const updatedObjects = isCowObjects(state.objects)
		? createCowObjects(state.objects)
		: copyObjectsRecord(state.objects);
	for (const rootGroupId of rootGroupIds) {
		updateGroupsFromRoot(updatedObjects, rootGroupId);
	}

	return {
		...state,
		objects: updatedObjects,
	};
}

/**
 * Traverses upward from the given object to find the topmost ancestor group,
 * the climb stopping under a flow (whose frame is not derived from its children).
 *
 * Returns the root id only when it actually resolves to a group; if the start
 * object does not exist, or the topmost ancestor is not a group (e.g. an
 * ungrouped shape), `undefined` is returned so the caller can early-return
 * without copying the object map.
 */
function findRootGroupId(
	objects: Record<string, ObjectState>,
	groupId: string,
): string | undefined {
	let currentId: string | undefined = groupId;
	let rootId: string | undefined = undefined;

	while (currentId) {
		const obj: ObjectState | undefined = objects[currentId];
		// A flow stacks a group rather than framing it, so the climb ends below it.
		if (!obj || isFlowState(obj)) {
			break;
		}

		rootId = currentId;
		currentId = obj.parentId;
	}

	if (!rootId || objects[rootId]?.type !== "group") {
		return undefined;
	}

	return rootId;
}

/**
 * Recursively updates all groups in the subtree rooted at the given group.
 * Processes children first to ensure correct bottom-up bounds propagation.
 *
 * The group hierarchy is a validated tree (acyclic) by the time it reaches
 * internal code, so recursion terminates without a cycle guard.
 */
function updateGroupsFromRoot(
	objects: Record<string, ObjectState>,
	groupId: string,
): void {
	const group = objects[groupId];
	if (!group || group.type !== "group") {
		return;
	}

	const groupState = group as GroupState;

	for (const childId of groupState.childIds ?? []) {
		const child = objects[childId];
		if (child?.type === "group") {
			updateGroupsFromRoot(objects, childId);
		}
	}

	const updatedGroup = updateGroupBounds(objects, groupId);
	if (updatedGroup) {
		objects[groupId] = updatedGroup;
	}
}
