import { GroupFeatures } from "@jiscribe/doc/model/objects/primitives/group/GroupDoc";

import { isConnectorState } from "../../../states/objects/connector/ConnectorState";
import { isFlowState } from "../../../states/objects/primitives/flow/FlowState";
import type { GroupState } from "../../../states/objects/primitives/group/GroupState";
import { calculateOrientedBoundsFromChildIds } from "../../../states/utils/calculateGroupOrientedBounds";
import {
	type ContainerState,
	withChildIds,
} from "../../../states/utils/containerState";
import type { CanvasControllerState } from "../../CanvasTypes";
import { cleanupGroups } from "../../utils/cleanupGroups";
import { closeStencilPopups } from "../../utils/closeStencilPopups";
import { findLowestCommonAncestor } from "../../utils/findLowestCommonAncestor";
import { isGroupableAroundFlows } from "../../utils/flowSelectionRules";
import { sortObjectIdsByZOrder } from "../../utils/sortObjectIdsByZOrder";
import { updateGroupBoundsFromRoot } from "../../utils/updateGroupBoundsFromRoot";
import type { ExecutableCommand } from "../CommandTypes";

export const GroupCommand: ExecutableCommand = {
	id: "group",
	label: { en: "Group", ja: "グループ化" },
	category: "arrange",
	shortcuts: {
		mac: [{ code: "KeyG", meta: true }],
		win: [{ code: "KeyG", ctrl: true }],
		default: [{ code: "KeyG", ctrl: true }],
	},

	// Connectors are never groupable (they follow their endpoints, not a group transform),
	// so only shape-type selections count toward the "2 or more" requirement. A flow
	// is never grouped, and what a flow stacks is grouped only with the flow's other
	// children (isGroupableAroundFlows).
	canExecute: (state) => {
		const shapeIds = state.selection.objectIds.filter(
			(id) => !isConnectorState(state.objects[id]),
		);
		return (
			shapeIds.length >= 2 && isGroupableAroundFlows(shapeIds, state.objects)
		);
	},

	execute: (state) => {
		const groupId = crypto.randomUUID();
		// Defensively drop connectors here too: even if a selection path leaks a connector
		// into the selection, it must not be pulled into the group (the bounds calculation
		// would treat it as a Poly and use its waypoints only, yielding a wrong OBB).
		const selectedIds = state.selection.objectIds.filter(
			(id) => !isConnectorState(state.objects[id]),
		);
		const selectedSet = new Set(selectedIds);
		const lockAspectRatio = state.multiSelectGroup?.lockAspectRatio ?? false;

		// Decide which group the new group is placed directly under, using the LCA (lowest common ancestor).
		// Example: selecting rect-1 and rect-2 under group-A yields an LCA of group-A, and the
		// new group is inserted as a child of group-A.
		// If the selected items share no common ancestor group, it is undefined (placed at the root).
		const lcaId = findLowestCommonAncestor(selectedIds, state.objects);

		// Sort selectedIds by z-order so the shapes' stacking order is preserved after grouping
		const childIds = sortObjectIdsByZOrder(
			selectedIds,
			state.objects,
			state.rootIds,
		);

		// Compute the new group's bounds directly from its children-to-be
		// (the group does not exist yet, so no placeholder object is needed)
		const bounds = calculateOrientedBoundsFromChildIds(
			state.objects,
			childIds,
			{
				rotation: 0,
				scaleX: 1,
				scaleY: 1,
			},
		);

		// GroupState invariant: never create a group without a valid (> 0) frame.
		// bounds is null only when no selected shape contributes geometry, which
		// canExecute should already rule out — abort instead of creating a
		// zero-size group (the divisor in transformFrameByGroup).
		if (!bounds) {
			return state;
		}

		// Create the group with the computed bounds
		const newGroup = {
			id: groupId,
			type: "group",
			// features must be stamped on creation, as every object state carries its
			// type's (ObjectState.features): the sides that read it off the object
			// rather than through a registry would otherwise see a group declaring
			// nothing.
			features: GroupFeatures,
			parentId: lcaId,
			rotation: 0,
			scaleX: 1,
			scaleY: 1,
			childIds,
			cx: bounds.cx,
			cy: bounds.cy,
			width: bounds.width,
			height: bounds.height,
			lockAspectRatio,
		} as unknown as GroupState;

		// Add the new group to objects and reassign each child item's parentId to the new group
		const updatedObjects = { ...state.objects, [groupId]: newGroup };
		for (const childId of childIds) {
			updatedObjects[childId] = {
				...updatedObjects[childId],
				parentId: groupId,
			};
		}

		// Remove each selected item from its original parent group's childIds.
		// Record the affected parents in affectedParentIds since their bounds must be updated later.
		const affectedParentIds = new Set<string>();
		for (const id of selectedIds) {
			const parentId = state.objects[id]?.parentId;
			if (parentId != null) {
				const parent = updatedObjects[parentId] as ContainerState;
				if (parent) {
					updatedObjects[parentId] = withChildIds(
						parent,
						parent.childIds.filter((cid) => cid !== id),
					);
					affectedParentIds.add(parentId);
				}
			}
		}

		let updatedRootIds = state.rootIds;

		const lca = lcaId != null ? state.objects[lcaId] : undefined;
		if (lcaId != null && isFlowState(lca)) {
			// ── The LCA is a flow: the members are its children, and the group is stacked
			// where the first of them was ──────────────
			const firstIndex = lca.childIds.findIndex((id) => selectedSet.has(id));
			const remainingChildIds = (updatedObjects[lcaId] as ContainerState)
				.childIds;
			const stackedIds = [...remainingChildIds];
			stackedIds.splice(
				lca.childIds.slice(0, firstIndex).filter((id) => !selectedSet.has(id))
					.length,
				0,
				groupId,
			);
			updatedObjects[lcaId] = withChildIds(lca, stackedIds);
			updatedRootIds = state.rootIds.filter((id) => !selectedSet.has(id));
		} else if (lcaId != null) {
			// ── LCA exists: append the new group to the end of the LCA's childIds (frontmost) ──────────────
			const currentLcaChildIds = (updatedObjects[lcaId] as GroupState).childIds;

			updatedObjects[lcaId] = {
				...(updatedObjects[lcaId] as GroupState),
				childIds: [...currentLcaChildIds, groupId],
			} as GroupState;

			// The LCA itself is never removed from rootIds by the selected items, so
			// remove any selected items that were at the root
			updatedRootIds = state.rootIds.filter((id) => !selectedSet.has(id));
		} else {
			// ── No LCA: place the new group at the end of the root (frontmost) ──────────────
			updatedObjects[groupId] = {
				...(updatedObjects[groupId] as GroupState),
				parentId: undefined,
			} as GroupState;

			const currentRootIds = state.rootIds.filter((id) => !selectedSet.has(id));
			updatedRootIds = [...currentRootIds, groupId];
		}

		// Clean up groups (including the LCA) that became empty or singletons as a side effect of removing the selected items.
		// If the LCA itself is reduced to one item, cleanupGroups dissolves it (this is correct behavior).
		let nextState: CanvasControllerState = {
			...state,
			objects: updatedObjects,
			rootIds: updatedRootIds,
			selection: { objectIds: [groupId], part: null },
			// The marquee's multiSelectGroup must not survive into the single-group
			// selection: stale, it swallows lockAspectRatio reads/writes meant for
			// the real group object (multiSelectGroup takes precedence in both).
			multiSelectGroup: null,
			objectMenuOpenId: null,
			...closeStencilPopups(),
			lastDuplicate: null,
			commitVersion: state.commitVersion + 1,
		};
		for (const parentId of affectedParentIds) {
			nextState = updateGroupBoundsFromRoot(nextState, parentId);
		}
		return cleanupGroups(nextState);
	},
};
