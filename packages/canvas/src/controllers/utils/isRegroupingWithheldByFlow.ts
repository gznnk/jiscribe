import type { ObjectState } from "../../states/objects/base/ObjectState";
import { isFigureState } from "../../states/objects/primitives/figure/FigureState";
import {
	findEnclosingFlow,
	isFlowState,
	isPlacedByParentState,
} from "../../states/objects/primitives/flow/FlowState";
import { isGroupState } from "../../states/objects/primitives/group/GroupState";

/**
 * Whether grouping the selection is withheld because it would change what a flow
 * holds or put a flow where none may sit: true when the selection names a flow (a
 * flow sits at the root alone), or an object in a flow other than shapes sharing
 * one group or one figure inside it, which stay in that group or figure. Grouping a
 * flow's children is how they would leave it or change order, which nothing offers
 * yet.
 *
 * @param selectedIds - The ids the group command would group, connectors left out
 * @param objects - The map they are looked up in
 */
export const isGroupingWithheldByFlow = (
	selectedIds: readonly string[],
	objects: Readonly<Record<string, ObjectState>>,
): boolean => {
	if (selectedIds.some((id) => isFlowState(objects[id]))) {
		return true;
	}
	if (
		selectedIds.every(
			(id) => findEnclosingFlow(objects[id], objects) === undefined,
		)
	) {
		return false;
	}
	const sharedParentId = objects[selectedIds[0]]?.parentId;
	return !(
		sharedParentId !== undefined &&
		(isGroupState(objects[sharedParentId]) ||
			isFigureState(objects[sharedParentId])) &&
		selectedIds.every((id) => objects[id]?.parentId === sharedParentId)
	);
};

/**
 * Whether ungrouping the selection is withheld because a group it names is a
 * flow's child: dissolving it would put its members into the flow's reading order,
 * which nothing offers yet.
 *
 * @param selectedIds - The groups the ungroup command would dissolve
 * @param objects - The map they are looked up in
 */
export const isUngroupingWithheldByFlow = (
	selectedIds: readonly string[],
	objects: Readonly<Record<string, ObjectState>>,
): boolean =>
	selectedIds.some((id) => isPlacedByParentState(objects[id], objects));
