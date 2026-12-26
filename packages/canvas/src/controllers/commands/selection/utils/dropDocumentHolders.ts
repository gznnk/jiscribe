import { holdsEmbeddedDoc } from "@jiscribe/doc";

import { cleanupConnectorsOnDelete } from "./cleanupConnectorsOnDelete";
import type { ObjectState } from "../../../../states/objects/base/ObjectState";
import {
	isParentState,
	type ParentState,
} from "../../../../states/objects/base/ParentState";
import { isGroupState } from "../../../../states/objects/primitives/group/GroupState";
import type { ICanvasRegistries } from "../../../registries/ICanvasRegistries";
import type { ClipboardData } from "../ClipboardData";

/**
 * A clipboard set less the objects holding a document (a `canvas` object), for a
 * document that may hold none itself: an opened canvas. The rest is left as deleting
 * them would leave it: a connector on one loses that end or goes with it
 * (cleanupConnectorsOnDelete), and a group they were all of goes too.
 *
 * @param data - A payload isClipboardData accepted; not mutated
 * @param registries - Read for the types' declarations and the connectors' routes
 * @returns `data` itself when it holds none; null when nothing else was in it
 */
export const dropDocumentHolders = (
	data: ClipboardData,
	registries: ICanvasRegistries,
): ClipboardData | null => {
	const holderIds = new Set(
		Object.keys(data.objects).filter((id) =>
			holdsEmbeddedDoc(
				registries.objectMapper.getFeatures(data.objects[id].type),
			),
		),
	);
	if (holderIds.size === 0) {
		return data;
	}
	const { objects, rootIds } = cleanupConnectorsOnDelete(
		data,
		holderIds,
		registries,
	);

	const keptObjects: Record<string, ObjectState> = {};
	/** Keeps the object with what is left under it; false when nothing of it is. */
	const keep = (id: string): boolean => {
		const object = objects[id];
		if (holderIds.has(id)) {
			return false;
		}
		if (!isParentState(object)) {
			keptObjects[id] = object;
			return true;
		}
		const childIds = object.childIds.filter(keep);
		if (isGroupState(object) && childIds.length === 0) {
			return false;
		}
		keptObjects[id] = { ...object, childIds } as ParentState;
		return true;
	};
	const keptRootIds = rootIds.filter(keep);
	return keptRootIds.length === 0
		? null
		: { ...data, objects: keptObjects, rootIds: keptRootIds };
};
