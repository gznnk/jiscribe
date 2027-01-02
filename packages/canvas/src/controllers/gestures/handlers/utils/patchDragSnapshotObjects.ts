import type { ObjectState } from "../../../../states/objects/base/ObjectState";
import type { CanvasControllerState } from "../../../CanvasTypes";

/**
 * Writes what a dragStart handler changed in `objects` into the open drag's
 * `startSnapshot.objects` too, so the frames rebuilt from the snapshot keep it.
 * Every object whose reference differs from `previousObjects` is copied over,
 * an added one included. Only `objects` is patched: the keyPoints, bboxes,
 * bboxEntries and snap candidates frozen beside it stay as they were.
 *
 * @param state - The state after the change; returned as is when no drag is
 *   open or `objects` is still `previousObjects`
 * @param previousObjects - `objects` before the change, which the snapshot was
 *   frozen from
 */
export const patchDragSnapshotObjects = (
	state: CanvasControllerState,
	previousObjects: Record<string, ObjectState>,
): CanvasControllerState => {
	const { drag } = state;
	if (drag === null || state.objects === previousObjects) {
		return state;
	}
	const snapshotObjects = { ...drag.startSnapshot.objects };
	for (const [objectId, changedObject] of Object.entries(state.objects)) {
		if (changedObject !== previousObjects[objectId]) {
			snapshotObjects[objectId] = changedObject;
		}
	}
	return {
		...state,
		drag: {
			...drag,
			startSnapshot: { ...drag.startSnapshot, objects: snapshotObjects },
		},
	};
};
