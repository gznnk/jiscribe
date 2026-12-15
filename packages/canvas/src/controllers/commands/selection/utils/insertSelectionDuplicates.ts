import type { Point } from "@jiscribe/geometry";

import type { ObjectState } from "../../../../states/objects/base/ObjectState";
import type { ParentState } from "../../../../states/objects/base/ParentState";
import type { ObjectBehaviorRegistry } from "../../../gestures/registry/ObjectBehaviorRegistry";
import { collectConnectorsAttachedToSelection } from "../../../selection/readers/collectConnectorsAttachedToSelection";
import { cloneObjects } from "../../../utils/cloneObjects";
import { buildSelectedIdsWithDescendants } from "../../../utils/tree/buildSelectedIdsWithDescendants";
import { getRootConnectorIds } from "../../../utils/tree/getRootConnectorIds";
import { sortObjectIdsByZOrder } from "../../../utils/tree/sortObjectIdsByZOrder";

/** What {@link insertSelectionDuplicates} hands back. */
export type InsertedSelectionDuplicates = {
	/** A new plain Record: the source objects plus the copies, with the holding parent's `childIds` updated */
	objects: Record<string, ObjectState>;
	/** The source `rootIds` with the copies placed at the root appended in front; the same array when none are */
	rootIds: string[];
	/** The copied shapes (connectors excluded), back to front; the selection to give the copies */
	newObjectIds: string[];
	/** Source ID → copy ID, for every object copied (descendants and connectors included) */
	idRemap: Map<string, string>;
};

/**
 * Copies a selection into the document, the part Duplicate (Ctrl+D) and an
 * Alt-drag share: the selection with its descendants, plus the connectors
 * attached to it and to nothing outside it (collectConnectorsAttachedToSelection),
 * with every reference pointed at the copies (cloneObjects).
 *
 * The copies go inside the selection's parent, right after its last selected
 * child, when every selected object has that same parent; otherwise they go to
 * the root, in front of everything. Connectors always go to the root. Neither
 * the selection, the multi-select group nor `commitVersion` is touched.
 *
 * @param selectedIds - The objects to copy; must not be a lone connector
 *   (DuplicateCommand.canExecute)
 * @param objects - The document the copies are taken from and inserted into;
 *   left as it is
 * @param rootIds - The document's top-level order, back to front
 * @param offset - Added to every copy's position, in world units; `{ x: 0, y: 0 }`
 *   lays the copies exactly over their sources
 * @param objectBehavior - The canvas's object behavior registry, through which
 *   each copy is translated
 */
export const insertSelectionDuplicates = (
	selectedIds: readonly string[],
	objects: Record<string, ObjectState>,
	rootIds: string[],
	offset: Point,
	objectBehavior: ObjectBehaviorRegistry,
): InsertedSelectionDuplicates => {
	// ── 1. Collect the objects to duplicate ─────────────────────────────────────
	const selectedIdsWithDescendants = buildSelectedIdsWithDescendants(
		selectedIds,
		objects,
	);

	const allObjects: Record<string, ObjectState> = {};
	for (const id of selectedIdsWithDescendants) {
		const obj = objects[id];
		if (obj) {
			allObjects[id] = obj;
		}
	}

	// Same check as CopyCommand
	const connectorIds = collectConnectorsAttachedToSelection(
		getRootConnectorIds(objects, rootIds),
		objects,
		selectedIdsWithDescendants,
	);
	for (const connId of connectorIds) {
		allObjects[connId] = objects[connId];
	}

	// ── 2. Determine the destination parent ──────────────────────────────────────────
	// If all selected objects share the same parentId, duplicate inside that parent.
	// A parentId of undefined (root level) is treated as null.
	const firstParentId = objects[selectedIds[0]]?.parentId;
	const allSameParent = selectedIds.every(
		(id) => objects[id]?.parentId === firstParentId,
	);
	// targetParentId: string → duplicate within that parent, null → duplicate at root
	const targetParentId: string | null =
		allSameParent && firstParentId != null ? firstParentId : null;

	// ── 3. Duplicate the objects ─────────────────────────────────────────────
	// Sort the copy targets (objects + connectors) by z-order and duplicate them.
	// cloneObjects returns the new IDs in the same order, so for a root duplicate they can be stacked to the front as-is.
	const topLevelIds = sortObjectIdsByZOrder(
		[...selectedIds, ...connectorIds],
		objects,
		rootIds,
	);
	const { newObjects, newTopLevelIds, idRemap } = cloneObjects(
		topLevelIds,
		allObjects,
		offset,
		objectBehavior,
	);

	const mergedObjects = { ...objects, ...newObjects };

	// Split the new IDs into shapes and connectors by type.
	const newObjectIds = newTopLevelIds.filter(
		(id) => mergedObjects[id]?.type !== "connector",
	);
	const newConnectorIds = newTopLevelIds.filter(
		(id) => mergedObjects[id]?.type === "connector",
	);

	// ── 4. Insert into the destination parent ───────────────────────────────────
	let updatedRootIds = rootIds;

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
			updatedRootIds = [...rootIds, ...newConnectorIds];
		}
	} else {
		// Root duplicate: append newTopLevelIds (z-order preserved) to the front (end) as-is.
		updatedRootIds = [...rootIds, ...newTopLevelIds];
	}

	return {
		objects: mergedObjects,
		rootIds: updatedRootIds,
		newObjectIds,
		idRemap,
	};
};
