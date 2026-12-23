import { cleanupConnectorsOnDelete } from "./cleanupConnectorsOnDelete";
import {
	isParentState,
	type ParentState,
} from "../../../../states/objects/base/ParentState";
import type { DocSnapshotSource } from "../../../CanvasTypes";
import type { ICanvasRegistries } from "../../../registries/ICanvasRegistries";

/**
 * Takes objects out of a document: the objects themselves, their places in
 * `rootIds` and in the `childIds` of the parents that stay, and what the
 * connectors that referred to them held on to (cleanupConnectorsOnDelete).
 *
 * The groups this empties, leaves with one member or shrinks are left to the
 * settling (groupStructureSettleStep, groupFrameSettleStep).
 *
 * @param document - The document; an end that loses its shape becomes free where
 *   these objects draw it
 * @param removedIds - The objects to remove, every descendant of a removed
 *   parent included
 * @param registries - What the freed ends are resolved through, as they are drawn
 */
export const removeObjectsFromDocument = (
	{ objects, rootIds }: Pick<DocSnapshotSource, "objects" | "rootIds">,
	removedIds: ReadonlySet<string>,
	registries: ICanvasRegistries,
): Pick<DocSnapshotSource, "objects" | "rootIds"> => {
	// First, while the objects the ends are resolved against are all there.
	const cleaned = cleanupConnectorsOnDelete(
		{ objects, rootIds },
		removedIds,
		registries,
	);
	const remainingObjects = { ...cleaned.objects };
	const shrunkParentIds = new Set<string>();
	for (const id of removedIds) {
		delete remainingObjects[id];
		const parentId = objects[id]?.parentId;
		if (parentId !== undefined && !removedIds.has(parentId)) {
			shrunkParentIds.add(parentId);
		}
	}
	for (const parentId of shrunkParentIds) {
		const parent = remainingObjects[parentId];
		if (isParentState(parent)) {
			remainingObjects[parentId] = {
				...parent,
				childIds: parent.childIds.filter((childId) => !removedIds.has(childId)),
			} as ParentState;
		}
	}
	return {
		objects: remainingObjects,
		rootIds: cleaned.rootIds.filter((id) => !removedIds.has(id)),
	};
};
