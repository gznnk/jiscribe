import {
	collectCowChangedKeys,
	copyObjectsRecord,
	createCowObjects,
	isCowObjects,
} from "./cowObjects";
import type { ObjectState } from "../../states/objects/base/ObjectState";
import { isFlowState } from "../../states/objects/primitives/flow/FlowState";
import type { ObjectContentResizerRegistry } from "../../states/registry/ObjectContentResizerRegistry";
import { findAncestorFlowId } from "../../states/utils/containerState";
import { settleFlowState } from "../../states/utils/settleFlowState";
import type { CanvasControllerState } from "../CanvasTypes";

/**
 * The flows a change to one object can restack: the object itself when it is a
 * flow, and the flow above it otherwise — its parent, or the flow holding the group
 * it sits in — read in the state it is in and, for one that moved or went, in the
 * state it left.
 */
const collectAffectedFlowIds = (
	id: string,
	objects: Readonly<Record<string, ObjectState>>,
	previousObjects: Readonly<Record<string, ObjectState>>,
	flowIds: Set<string>,
): void => {
	const object = objects[id];
	if (isFlowState(object)) {
		flowIds.add(id);
		return;
	}
	const flowId = findAncestorFlowId(objects, id);
	if (flowId !== undefined) {
		flowIds.add(flowId);
	}
	const previousObject = previousObjects[id];
	if (
		previousObject !== undefined &&
		previousObject.parentId !== object?.parentId
	) {
		const previousFlowId = findAncestorFlowId(previousObjects, id);
		if (previousFlowId !== undefined) {
			flowIds.add(previousFlowId);
		}
	}
};

/**
 * Settles every flow a transition may have changed the stack of (settleFlowState):
 * a flow written itself, and the flow above each object written, added or removed,
 * a group's member at any depth included. The text a flow holds is put at its inner
 * width and measured again, and the children are moved so they stack top to bottom
 * with the flow's height following them.
 *
 * Runs right after reconcileObjectContentSizes on every path that runs it, so the
 * boxes it stacks are the measured ones. The objects to look at are read off the
 * difference between the two maps, which a copy-on-write view narrows to what the
 * transition wrote (collectCowChangedKeys); maps sharing no backing Record are
 * compared entry by entry, by reference. A re-measure that leaves the map as it
 * was hands in the state it measured from as `previousState`, so the boxes it
 * changed are what the comparison finds.
 *
 * @param state - The transition's result, its content-derived boxes already measured
 * @param previousState - The state to compare against: the one the transition started from, or the one a re-measure measured
 * @param contentResizer - The per-canvas content-resizer registry, measuring a text a flow gives a new width
 * @returns The same state reference when no flow changed; otherwise a state with the restacked objects swapped in, its `objects` a copy-on-write view when `state.objects` was one
 */
export const reconcileFlowLayouts = (
	state: CanvasControllerState,
	previousState: CanvasControllerState,
	contentResizer: ObjectContentResizerRegistry,
): CanvasControllerState => {
	if (state.objects === previousState.objects) {
		return state;
	}

	const flowIds = new Set<string>();
	const changedIds = collectCowChangedKeys(
		state.objects,
		previousState.objects,
	);
	if (changedIds) {
		for (const id of changedIds) {
			if (state.objects[id] !== previousState.objects[id]) {
				collectAffectedFlowIds(
					id,
					state.objects,
					previousState.objects,
					flowIds,
				);
			}
		}
	} else {
		for (const [id, object] of Object.entries(state.objects)) {
			if (object !== previousState.objects[id]) {
				collectAffectedFlowIds(
					id,
					state.objects,
					previousState.objects,
					flowIds,
				);
			}
		}
		for (const id of Object.keys(previousState.objects)) {
			if (!(id in state.objects)) {
				collectAffectedFlowIds(
					id,
					state.objects,
					previousState.objects,
					flowIds,
				);
			}
		}
	}
	if (flowIds.size === 0) {
		return state;
	}

	// A view stays a view, so the next frame still narrows its scan (#213).
	const settledObjects = isCowObjects(state.objects)
		? createCowObjects(state.objects)
		: copyObjectsRecord(state.objects);
	let isWritten = false;
	for (const flowId of flowIds) {
		if (settleFlowState(settledObjects, flowId, contentResizer)) {
			isWritten = true;
		}
	}
	return isWritten ? { ...state, objects: settledObjects } : state;
};
