import { findLowestCommonAncestor } from "./findLowestCommonAncestor";
import type { ObjectState } from "../../states/objects/base/ObjectState";
import { isFlowState } from "../../states/objects/primitives/flow/FlowState";
import { isGroupState } from "../../states/objects/primitives/group/GroupState";
import type { GroupState } from "../../states/objects/primitives/group/GroupState";
import { isTextState } from "../../states/objects/primitives/text/TextState";
import {
	findAncestorFlowId,
	findParentFlow,
	isStackableInFlow,
} from "../../states/utils/containerState";
import type { CanvasControllerState } from "../CanvasTypes";
import type { TransformProperty } from "../reducer/CanvasActions";

/**
 * Whether any of the objects is stacked directly in a flow, which decides where it
 * sits: the arrow keys and the stacking-order commands leave such a selection alone
 * (a move drag reorders a child or takes it out instead).
 *
 * @param ids - The objects asked about, typically the selection
 * @param objects - The object map their parents are looked up in
 */
export const includesFlowChild = (
	ids: readonly string[],
	objects: Readonly<Record<string, ObjectState>>,
): boolean =>
	ids.some((id) => findParentFlow(objects, objects[id]) !== undefined);

/**
 * Whether the objects hold something a rotation cannot be written to: a flow, which
 * never turns, or a group a flow stacks, which a flow only stacks upright. A
 * multi-selection is rotated by writing each member's rotation, so one such member
 * rules out the whole selection.
 *
 * @param ids - The objects asked about, typically the selection
 * @param objects - The object map their parents are looked up in
 */
export const includesUnturnableInFlow = (
	ids: readonly string[],
	objects: Readonly<Record<string, ObjectState>>,
): boolean =>
	ids.some((id) => {
		const object = objects[id];
		return (
			isFlowState(object) ||
			(isGroupState(object) && findParentFlow(objects, object) !== undefined)
		);
	});

/**
 * Whether a selection may be grouped as far as flows are concerned: it holds no
 * flow, and either nothing in it is under a flow, or all of it is under the same
 * one with the common parent being either that flow (every member then stacked in
 * it directly) or a group inside it.
 *
 * @param ids - The objects to group, connectors already left out
 * @param objects - The object map their parents are looked up in
 */
export const isGroupableAroundFlows = (
	ids: readonly string[],
	objects: Readonly<Record<string, ObjectState>>,
): boolean => {
	if (ids.some((id) => isFlowState(objects[id]))) {
		return false;
	}
	const flowIds = new Set(ids.map((id) => findAncestorFlowId(objects, id)));
	if (flowIds.size !== 1) {
		return false;
	}
	const [flowId] = flowIds;
	if (flowId === undefined) {
		return true;
	}
	return (
		findLowestCommonAncestor(ids, objects) !== flowId ||
		ids.every((id) => objects[id]?.parentId === flowId)
	);
};

/**
 * Whether a field of the sidebar's frame is the flow's to decide for the current
 * selection: the position of an object a flow stacks and the width of a text it
 * stacks (the flow places it and wraps it at its inner width), the height of a
 * flow (the stack's), and the rotation of a flow or of a group it stacks.
 *
 * @param state - The state whose selection the field edits
 * @param property - The field
 * @returns True when the field is to be shown but not edited, and an edit of it refused
 */
export const isTransformPropertyHeldByFlow = (
	state: Pick<CanvasControllerState, "objects" | "selection">,
	property: TransformProperty,
): boolean => {
	const { objects } = state;
	return state.selection.objectIds.some((id) => {
		const object = objects[id];
		if (object === undefined) {
			return false;
		}
		const isStacked = findParentFlow(objects, object) !== undefined;
		switch (property) {
			case "x":
			case "y":
				return isStacked;
			case "width":
				return isStacked && isTextState(object);
			case "height":
				return isFlowState(object);
			case "rotation":
				return includesUnturnableInFlow([id], objects);
		}
	});
};

/**
 * Whether dissolving the group would stand in a flow directly something a flow
 * cannot stack (isStackableInFlow; a group only holds a turned group among those):
 * the group is stacked in a flow and holds one.
 *
 * @param group - The group to dissolve
 * @param objects - The object map its parent and children are looked up in
 */
export const isDissolvingIntoTurnedFlowChild = (
	group: GroupState,
	objects: Readonly<Record<string, ObjectState>>,
): boolean =>
	findParentFlow(objects, group) !== undefined &&
	group.childIds.some((childId) => {
		const child = objects[childId];
		return child !== undefined && !isStackableInFlow(child);
	});
