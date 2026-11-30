import { isGroupState } from "../../../states/objects/primitives/group/GroupState";
import type { GroupState } from "../../../states/objects/primitives/group/GroupState";
import {
	type ContainerState,
	withChildIds,
} from "../../../states/utils/containerState";
import { createMultiSelectGroup } from "../../selection/readers/createMultiSelectGroup";
import { closeStencilPopups } from "../../utils/closeStencilPopups";
import { isDissolvingIntoTurnedFlowChild } from "../../utils/flowSelectionRules";
import { updateGroupBounds } from "../../utils/updateGroupBounds";
import type { ExecutableCommand } from "../CommandTypes";

export const UngroupCommand: ExecutableCommand = {
	id: "ungroup",
	label: { en: "Ungroup", ja: "グループ解除" },
	category: "arrange",
	shortcuts: {
		mac: [{ code: "KeyG", meta: true, shift: true }],
		win: [{ code: "KeyG", ctrl: true, shift: true }],
		default: [{ code: "KeyG", ctrl: true, shift: true }],
	},

	canExecute: (state) => {
		if (state.selection.objectIds.length === 0) {
			return false;
		}
		// All selected objects must be groups, and none a flow stacks while holding a
		// turned group, which the flow could not stack once released
		return state.selection.objectIds.every((id) => {
			const object = state.objects[id];
			return (
				isGroupState(object) &&
				!isDissolvingIntoTurnedFlowChild(object, state.objects)
			);
		});
	},

	execute: (state, registries) => {
		const updatedObjects = { ...state.objects };
		let updatedRootIds = [...state.rootIds];
		const promotedChildIds: string[] = [];

		for (const groupId of state.selection.objectIds) {
			const group = updatedObjects[groupId] as GroupState;
			if (!group || group.type !== "group") {
				continue;
			}

			const parentId = group.parentId;
			const childIds = group.childIds;

			// Promote children: set their parentId to the group's parent (undefined if root)
			for (const childId of childIds) {
				updatedObjects[childId] = {
					...updatedObjects[childId],
					parentId: parentId ?? undefined,
				};
				promotedChildIds.push(childId);
			}

			// Replace group with its children in the appropriate list
			if (parentId != null) {
				// Group is inside another group, or stacked in a flow: the children take
				// its place in the parent's childIds, in the order the group held them
				const parent = updatedObjects[parentId] as ContainerState;
				updatedObjects[parentId] = withChildIds(
					parent,
					parent.childIds.flatMap((id) => (id === groupId ? childIds : [id])),
				);

				// Update parent's bounds after child list changes
				const updatedParent = updateGroupBounds(updatedObjects, parentId);
				if (updatedParent) {
					updatedObjects[parentId] = updatedParent;
				}
			} else {
				// Group is at root: update rootIds
				updatedRootIds = updatedRootIds.flatMap((id) =>
					id === groupId ? childIds : [id],
				);
			}

			// Remove the group object
			delete updatedObjects[groupId];
		}

		return {
			...state,
			objects: updatedObjects,
			rootIds: updatedRootIds,
			selection: { objectIds: promotedChildIds, part: null },
			multiSelectGroup: createMultiSelectGroup(
				promotedChildIds,
				updatedObjects,
				registries,
				null,
			),
			objectMenuOpenId: null,
			...closeStencilPopups(),
			lastDuplicate: null,
			commitVersion: state.commitVersion + 1,
		};
	},
};
