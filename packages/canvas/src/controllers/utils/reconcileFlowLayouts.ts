import { calcBoundingBox } from "@jiscribe/geometry";
import type { Point } from "@jiscribe/geometry";

import { collectDescendantIds } from "./collectDescendantIds";
import {
	collectCowChangedKeys,
	copyObjectsRecord,
	createCowObjects,
	isCowObjects,
	materializeObjects,
} from "./cowObjects";
import { keepUnmovedObjects } from "./keepUnmovedObjects";
import type { ObjectState } from "../../states/objects/base/ObjectState";
import { isFlowState } from "../../states/objects/primitives/flow/FlowState";
import { isGroupState } from "../../states/objects/primitives/group/GroupState";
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
	const draggedGroupTopLefts = readDraggedGroupTopLefts(state);
	let isWritten = false;
	for (const flowId of flowIds) {
		if (
			settleFlowState(
				settledObjects,
				flowId,
				contentResizer,
				draggedGroupTopLefts,
			)
		) {
			isWritten = true;
			// A drag frame restacks from the start state every time, so what lands
			// where the previous frame put it is handed back as the previous object.
			if (draggedGroupTopLefts !== undefined) {
				keepUnmovedObjects(
					settledObjects,
					state.objects,
					previousState.objects,
					[flowId, ...collectDescendantIds(flowId, state.objects)],
				);
			}
		}
	}
	return isWritten ? { ...state, objects: settledObjects } : state;
};

/**
 * The groups a flow stacks that a move or transform drag under way is working
 * inside — the group directly in the flow above each dragged object, not one that is
 * dragged itself — each with the top-left of its box when the drag started, which
 * is where it is held while the drag goes on (settleFlowState). Undefined when no
 * such drag is under way, the dragEnd included: by then the handler has settled the
 * group's frame and the flow places the group by it.
 */
const readDraggedGroupTopLefts = (
	state: CanvasControllerState,
): ReadonlyMap<string, Point> | undefined => {
	const { drag } = state;
	if (drag === null || (drag.kind !== "move" && drag.kind !== "transform")) {
		return undefined;
	}
	const startObjects = drag.startSnapshot.objects;
	let topLefts: Map<string, Point> | undefined;
	for (const selectedId of state.selection.objectIds) {
		let childId = selectedId;
		let parent = state.objects[state.objects[childId]?.parentId ?? ""];
		// Bounded by the depth of the tree, which the parser keeps acyclic.
		while (parent !== undefined && !isFlowState(parent)) {
			childId = parent.id;
			parent = state.objects[parent.parentId ?? ""];
		}
		const startGroup = startObjects[childId];
		if (
			parent === undefined ||
			childId === selectedId ||
			!isGroupState(startGroup)
		) {
			continue;
		}
		const startBox = calcBoundingBox(startGroup);
		topLefts ??= new Map();
		topLefts.set(childId, { x: startBox.left, y: startBox.top });
	}
	return topLefts;
};
