import type { ObjectState } from "../../../states/objects/base/ObjectState";
import type { ParentState } from "../../../states/objects/base/ParentState";
import type { CanvasControllerState } from "../../CanvasTypes";
import { computeDuplicateOffset } from "./utils/computeDuplicateOffset";
import { collectConnectorsAttachedToSelection } from "../../selection/readers/collectConnectorsAttachedToSelection";
import { createMultiSelectGroup } from "../../selection/readers/createMultiSelectGroup";
import { getSelectedConnectorId } from "../../selection/readers/getSelectedConnectorId";
import { getSelectionCenter } from "../../selection/readers/getSelectionCenter";
import { calcViewportToRevealObjects } from "../../utils/camera/calcViewportToRevealObjects";
import { resolveScrollWallPadding } from "../../utils/camera/resolveScrollWallPadding";
import { cloneObjects } from "../../utils/cloneObjects";
import { buildSelectedIdsWithDescendants } from "../../utils/tree/buildSelectedIdsWithDescendants";
import { getRootConnectorIds } from "../../utils/tree/getRootConnectorIds";
import { sortObjectIdsByZOrder } from "../../utils/tree/sortObjectIdsByZOrder";
import type { ExecutableCommand } from "../CommandTypes";

export const DuplicateCommand: ExecutableCommand = {
	id: "duplicate",
	label: { en: "Duplicate", ja: "複製" },
	category: "edit",
	shortcuts: {
		mac: [{ code: "KeyD", meta: true }],
		win: [{ code: "KeyD", ctrl: true }],
		default: [{ code: "KeyD", ctrl: true }],
	},

	// Not offered for a lone connector: a connector is duplicated as part of the
	// shapes it runs between (collectConnectorsAttachedToSelection), never on its
	// own.
	canExecute: (state) =>
		state.selection.objectIds.length > 0 &&
		getSelectedConnectorId(state) === null,

	execute: (state, registries) => {
		const { objectIds: selectedIds } = state.selection;

		// ── 1. Collect the objects to duplicate ─────────────────────────────────────
		const selectedIdsWithDescendants = buildSelectedIdsWithDescendants(
			selectedIds,
			state.objects,
		);

		const allObjects: Record<string, ObjectState> = {};
		for (const id of selectedIdsWithDescendants) {
			const obj = state.objects[id];
			if (obj) {
				allObjects[id] = obj;
			}
		}

		// Only duplicate connectors whose both endpoints are within the selection (same check as CopyCommand)
		const connectorIds = collectConnectorsAttachedToSelection(
			getRootConnectorIds(state.objects, state.rootIds),
			state.objects,
			selectedIdsWithDescendants,
		);
		for (const connId of connectorIds) {
			allObjects[connId] = state.objects[connId];
		}

		// ── 2. Determine the destination parent ──────────────────────────────────────────
		// If all selected objects share the same parentId, duplicate inside that parent.
		// A parentId of undefined (root level) is treated as null.
		const firstParentId = state.objects[selectedIds[0]]?.parentId;
		const allSameParent = selectedIds.every(
			(id) => state.objects[id]?.parentId === firstParentId,
		);
		// targetParentId: string → duplicate within that parent, null → duplicate at root
		const targetParentId: string | null =
			allSameParent && firstParentId != null ? firstParentId : null;

		// ── 3. Compute the offset (move-aware) ────────────────────────────────────
		const offset = computeDuplicateOffset(state);

		// ── 4. Duplicate the objects ─────────────────────────────────────────────
		// Sort the copy targets (objects + connectors) by z-order and duplicate them.
		// cloneObjects returns the new IDs in the same order, so for a root duplicate they can be stacked to the front as-is.
		const topLevelIds = sortObjectIdsByZOrder(
			[...selectedIds, ...connectorIds],
			state.objects,
			state.rootIds,
		);
		const { newObjects, newTopLevelIds } = cloneObjects(
			topLevelIds,
			allObjects,
			offset,
			registries.objectBehavior,
		);

		const mergedObjects = { ...state.objects, ...newObjects };

		// Split the new IDs into shapes and connectors by type.
		const newObjectIds = newTopLevelIds.filter(
			(id) => mergedObjects[id]?.type !== "connector",
		);
		const newConnectorIds = newTopLevelIds.filter(
			(id) => mergedObjects[id]?.type === "connector",
		);

		// ── 5. Insert into the destination parent ───────────────────────────────────
		let updatedRootIds = state.rootIds;

		if (targetParentId !== null) {
			// In-parent duplicate: set parentId to the common parent
			for (const newId of newObjectIds) {
				mergedObjects[newId] = {
					...mergedObjects[newId],
					parentId: targetParentId,
				};
			}

			// Insert the new objects into the holding parent's childIds (right after the last selected position)
			const holdingParent = mergedObjects[targetParentId] as ParentState;
			const childIds = [...holdingParent.childIds];
			const selectedSet = new Set(selectedIds);
			const lastSelectedIndex = childIds.reduce(
				(max, id, i) => (selectedSet.has(id) ? i : max),
				-1,
			);
			childIds.splice(lastSelectedIndex + 1, 0, ...newObjectIds);
			mergedObjects[targetParentId] = {
				...holdingParent,
				childIds,
			} as ParentState;
			// Connectors are never children of a parent, so add the duplicated ones to the top-level rootIds
			if (newConnectorIds.length > 0) {
				updatedRootIds = [...state.rootIds, ...newConnectorIds];
			}
		} else {
			// Root duplicate: append newTopLevelIds (z-order preserved) to the front (end) as-is.
			updatedRootIds = [...state.rootIds, ...newTopLevelIds];
		}

		// ── 6. Assemble the state ─────────────────────────────────────────────────
		// The parent group's frame is settled after the command
		// (groupFrameSettleStep); the center below reads the clones alone.
		const nextState: CanvasControllerState = {
			...state,
			objects: mergedObjects,
			rootIds: updatedRootIds,
			selection: { objectIds: newObjectIds, part: null },
			multiSelectGroup: createMultiSelectGroup(
				newObjectIds,
				mergedObjects,
				registries,
				null,
			),
			commitVersion: state.commitVersion + 1,
		};

		// ── 7. Update lastDuplicate (for the next move-aware offset calculation) ──────
		const newCenter = getSelectionCenter(nextState, newObjectIds);

		// ── 8. Pan to the copies when they land off screen ────────────────────────
		// Here rather than in the reducer: the context menu, toolbar and object
		// menu run Duplicate through handleCommand inside a GESTURE, which never
		// reaches a reducer-level reveal. The clones carry the content inputs of
		// their settled originals, so they measure the same before the settling.
		const viewport = calcViewportToRevealObjects(
			state.viewport,
			newObjectIds,
			mergedObjects,
			registries,
			resolveScrollWallPadding(state.scrollLimit.hostConfig, state.view),
		);

		return {
			...nextState,
			viewport,
			lastDuplicate: newCenter
				? { newIds: newObjectIds, cx: newCenter.cx, cy: newCenter.cy, offset }
				: null,
		};
	},
};
