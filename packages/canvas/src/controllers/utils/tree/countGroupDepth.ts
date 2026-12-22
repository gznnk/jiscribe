import type { ObjectState } from "../../../states/objects/base/ObjectState";

/**
 * How many levels of groups hold `objectId` in `objects`: 0 at the root, and
 * for an id `objects` does not hold.
 */
export const countGroupDepth = (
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
