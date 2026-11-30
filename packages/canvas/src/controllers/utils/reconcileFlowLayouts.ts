import { collectDescendantIds } from "./collectDescendantIds";
import {
	collectCowChangedKeys,
	copyObjectsRecord,
	createCowObjects,
	isCowObjects,
	materializeObjects,
} from "./cowObjects";
import { readDragStartExtra } from "./dragStartExtras";
import { FLOW_DRAG_FACTS_KEY } from "./flowDrop";
import { keepUnmovedObjects } from "./keepUnmovedObjects";
import { readDraggedGroupBoxes } from "./readDraggedGroupBoxes";
import type { ObjectState } from "../../states/objects/base/ObjectState";
import { isFlowState } from "../../states/objects/primitives/flow/FlowState";
import type { ObjectContentResizerRegistry } from "../../states/registry/ObjectContentResizerRegistry";
import { findAncestorFlowId } from "../../states/utils/parentState";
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
 * Whether a root list holds a flow, by the array itself: a flow stands at the
 * root only, so adding or removing one hands the state a new `rootIds`, and
 * nothing writes into a state's `rootIds` in place.
 */
const holdsFlowByRootIds = new WeakMap<readonly string[], boolean>();

/** Whether the state holds a flow, walking its root list the first time that list is seen. */
const holdsFlow = (state: CanvasControllerState): boolean => {
	const cached = holdsFlowByRootIds.get(state.rootIds);
	if (cached !== undefined) {
		return cached;
	}
	const holds = state.rootIds.some((id) => isFlowState(state.objects[id]));
	holdsFlowByRootIds.set(state.rootIds, holds);
	return holds;
};

/**
 * Settles every flow a transition may have changed the stack of (settleFlowState):
 * a flow written itself, and the flow above each object written, added or removed,
 * a group's member at any depth included. The text a flow holds is put at its inner
 * width and measured again, and the children are moved so they stack top to bottom
 * with the flow's height following them.
 *
 * Runs right after reconcileObjectContentSizes, the two always together through
 * reconcileDerivedLayout, so the boxes it stacks are the measured ones. The objects
 * to look at are read off the difference between the two maps, which a copy-on-write
 * view narrows to what the transition wrote (collectCowChangedKeys); maps sharing no
 * backing Record are compared entry by entry, by reference. A re-measure that leaves the map as it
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
	// Only the flows of `state` are restacked, so one holding none has nothing to settle.
	if (state.objects === previousState.objects || !holdsFlow(state)) {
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
		// Read out of a view once, rather than through its traps per entry: the close
		// of every drag compares the flattened map with the last frame's view.
		const objects = materializeObjects(state.objects);
		const previousObjects = materializeObjects(previousState.objects);
		for (const [id, object] of Object.entries(objects)) {
			if (object !== previousObjects[id]) {
				collectAffectedFlowIds(id, objects, previousObjects, flowIds);
			}
		}
		for (const id of Object.keys(previousObjects)) {
			if (!(id in objects)) {
				collectAffectedFlowIds(id, objects, previousObjects, flowIds);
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
	const draggedGroupBoxes = readDraggedGroupBoxes(state);
	const heldFlowIds = readFlowsHeldByDrop(state);
	let isWritten = false;
	for (const flowId of flowIds) {
		if (heldFlowIds?.has(flowId) === true) {
			continue;
		}
		if (
			settleFlowState(settledObjects, flowId, contentResizer, draggedGroupBoxes)
		) {
			isWritten = true;
			// A drag frame restacks from the start state every time, so what lands
			// where the previous frame put it is handed back as the previous object.
			if (draggedGroupBoxes !== undefined) {
				keepUnmovedObjects(
					settledObjects,
					state.objects,
					previousState.objects,
					// What this settle wrote, besides what the frame itself did: a drag
					// frame's map is a view, so it is narrowed to what moved.
					collectCowChangedKeys(settledObjects, state.objects) ?? [
						flowId,
						...collectDescendantIds(flowId, state.objects),
					],
				);
			}
		}
	}
	return isWritten ? { ...state, objects: settledObjects } : state;
};

/**
 * The flows a move drag that may drop into a flow (FlowDragFacts' `"drop"`) is
 * taking children out of, whichever handler took the frame: while it lasts they keep the stack they had, the place a child
 * left standing empty, and are restacked once the release has put the children
 * where they go. Undefined for every other transition, the dragEnd included.
 */
const readFlowsHeldByDrop = (
	state: CanvasControllerState,
): ReadonlySet<string> | undefined => {
	const { drag } = state;
	if (
		drag?.kind !== "move" ||
		readDragStartExtra(drag.startSnapshot, FLOW_DRAG_FACTS_KEY)?.flowEffect !==
			"drop"
	) {
		return undefined;
	}
	const flowIds = new Set<string>();
	for (const id of state.selection.objectIds) {
		const parentId = drag.startSnapshot.objects[id]?.parentId;
		if (parentId !== undefined) {
			flowIds.add(parentId);
		}
	}
	return flowIds;
};
