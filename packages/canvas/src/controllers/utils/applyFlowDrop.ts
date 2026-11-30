import { copyObjectsRecord } from "./cowObjects";
import { sortObjectIdsByZOrder } from "./sortObjectIdsByZOrder";
import type { ObjectState } from "../../states/objects/base/ObjectState";
import { isFlowState } from "../../states/objects/primitives/flow/FlowState";
import type { FlowState } from "../../states/objects/primitives/flow/FlowState";
import { calcStateRotatedBounds } from "../../states/utils/calcStateRotatedBounds";
import { findParentFlow, withChildIds } from "../../states/utils/parentState";
import type { FlowDropTarget } from "../CanvasTypes";

/** What a released drag does to the tree (applyFlowDrop). */
export type FlowDropResult =
	| {
			/** No object changes parent or place: the drop is a plain move. */
			kind: "moved";
	  }
	| {
			/** The children went back to the very places in their flow they came from: the drop changes nothing. */
			kind: "returned";
	  }
	| {
			/** Objects went into a flow, out of one or to another place in one. */
			kind: "restacked";
			/** The object map with the new parents and stacks, a plain record. */
			objects: Record<string, ObjectState>;
			/** The root ids with what left or joined the root. */
			rootIds: string[];
	  };

/** The objects in the order a flow stacks them: by the top of their box, then its left. */
const sortByBoxTop = (
	ids: readonly string[],
	objects: Readonly<Record<string, ObjectState>>,
): string[] => {
	const boxes = new Map(
		ids.map((id) => [
			id,
			objects[id] === undefined
				? null
				: calcStateRotatedBounds(objects[id], objects),
		]),
	);
	return [...ids].sort((left, right) => {
		const leftBox = boxes.get(left);
		const rightBox = boxes.get(right);
		if (!leftBox || !rightBox) {
			return 0;
		}
		return leftBox.y - rightBox.y || leftBox.x - rightBox.x;
	});
};

/**
 * Puts what a released drag brought where the drop takes it — the objects a move
 * drag moved, or the shape a stencil drag just made at the root — the one writer
 * of the parents a drag changes (`parentId`, `rootIds`, a flow's `childIds`). Into a
 * flow, the objects go together at the target's place, top to bottom by where their
 * boxes were let go; to a free drop, a flow's children leave it for the front of
 * the root in their stacking order, and what was at the root stays where it is.
 * Positions are left as the drag put them: the reducer's settling stacks the flows
 * that changed.
 *
 * @param objects - The objects as the last frame of the drag left them
 * @param rootIds - The canvas's root ids as the drag left them: a move drag changes none, a stencil drag has added its shape
 * @param startObjects - Where the objects' parents and the flows' stacks are read as they were before the drop: a move drag's start state, or `objects` itself for a shape just made
 * @param movedIds - The top-level objects the drop places
 * @param target - Where the release drops them; null for a free drop
 */
export const applyFlowDrop = (
	objects: Readonly<Record<string, ObjectState>>,
	rootIds: readonly string[],
	startObjects: Readonly<Record<string, ObjectState>>,
	movedIds: readonly string[],
	target: FlowDropTarget | null,
): FlowDropResult => {
	const movedSet = new Set(movedIds);
	const stackedIds = movedIds.filter(
		(id) => findParentFlow(startObjects, startObjects[id]) !== undefined,
	);
	if (target === null && stackedIds.length === 0) {
		return { kind: "moved" };
	}

	const nextObjects = copyObjectsRecord(objects);
	const sourceFlowIds = new Set(
		stackedIds.map((id) => startObjects[id]?.parentId as string),
	);
	for (const flowId of sourceFlowIds) {
		const flow = startObjects[flowId];
		if (isFlowState(flow)) {
			nextObjects[flowId] = withChildIds(
				flow,
				flow.childIds.filter((childId) => !movedSet.has(childId)),
			);
		}
	}

	if (target === null) {
		for (const id of stackedIds) {
			nextObjects[id] = { ...nextObjects[id], parentId: undefined };
		}
		return {
			kind: "restacked",
			objects: nextObjects,
			rootIds: [
				...rootIds,
				...sortObjectIdsByZOrder(stackedIds, startObjects, [...rootIds]),
			],
		};
	}

	// The target is one of the flows the drag listed from its start state.
	const targetFlow = nextObjects[target.flowId] as FlowState;
	const stackedChildIds = [...targetFlow.childIds];
	stackedChildIds.splice(target.index, 0, ...sortByBoxTop(movedIds, objects));
	const startFlow = startObjects[target.flowId];
	if (
		isFlowState(startFlow) &&
		movedIds.every((id) => startObjects[id]?.parentId === target.flowId) &&
		stackedChildIds.length === startFlow.childIds.length &&
		stackedChildIds.every((id, index) => id === startFlow.childIds[index])
	) {
		return { kind: "returned" };
	}
	nextObjects[target.flowId] = withChildIds(targetFlow, stackedChildIds);
	for (const id of movedIds) {
		nextObjects[id] = { ...nextObjects[id], parentId: target.flowId };
	}
	return {
		kind: "restacked",
		objects: nextObjects,
		rootIds: rootIds.filter((id) => !movedSet.has(id)),
	};
};
