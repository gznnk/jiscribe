import { isGroupState } from "../../../../../states/objects/primitives/group/GroupState";
import type { CanvasControllerState } from "../../../../CanvasTypes";
import { walkParentChain } from "../../../../utils/walkParentChain";

/**
 * The groups a click drills through to reach an object, outermost first: the
 * run of groups directly above it, ending below the first ancestor that is not
 * a group. A child of any other parent is reached directly, so a parent that is
 * not a group, and everything above it, is left out.
 *
 * @param state - The canvas controller state
 * @param objectId - The clicked object; its own id is not included
 * @returns Group ids `[outermost, ..., immediate parent]`; empty at the root or
 *   when the immediate parent is not a group
 */
export function getEnclosingGroups(
	state: Pick<CanvasControllerState, "objects">,
	objectId: string,
): string[] {
	const groupIds: string[] = [];
	for (const ancestorId of walkParentChain(objectId, state.objects)) {
		if (!isGroupState(state.objects[ancestorId])) {
			break;
		}
		groupIds.push(ancestorId);
	}
	return groupIds.reverse();
}
