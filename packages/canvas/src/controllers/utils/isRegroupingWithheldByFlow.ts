import type { ObjectState } from "../../states/objects/base/ObjectState";
import { isFigureState } from "../../states/objects/primitives/figure/FigureState";
import {
	findEnclosingFlow,
	isFlowState,
} from "../../states/objects/primitives/flow/FlowState";

/** The id of the figure `object` sits in at any depth, or undefined when none holds it. */
const findEnclosingFigureId = (
	object: ObjectState | undefined,
	objects: Readonly<Record<string, ObjectState>>,
): string | undefined => {
	for (
		let parentId = object?.parentId;
		parentId !== undefined;
		parentId = objects[parentId]?.parentId
	) {
		if (isFigureState(objects[parentId])) {
			return parentId;
		}
	}
	return undefined;
};

/**
 * Whether grouping the selection is withheld because the new group would land in a
 * flow or take a flow in: true when the selection names a flow (a flow sits at the
 * root alone), or an object in a flow unless every selected object sits below one and
 * the same figure, where the group stays. So a flow's own text or figure is never
 * grouped, and neither are shapes of two figures or a figure's shape with one outside.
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
	const sharedFigureId = findEnclosingFigureId(
		objects[selectedIds[0]],
		objects,
	);
	return !(
		sharedFigureId !== undefined &&
		selectedIds.every(
			(id) => findEnclosingFigureId(objects[id], objects) === sharedFigureId,
		)
	);
};
