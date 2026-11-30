import { includesFlowChild } from "./flowSelectionRules";
import type { CanvasControllerState } from "../CanvasTypes";

/**
 * Determines whether the arrange (z-order change) command can be executed.
 *
 * Returns true when the selection is non-empty and all of it shares the same
 * parent (within the same group, or all at root). A connector is always directly
 * under root, so on its own it is always true. A flow's children are stacked in
 * the order the flow holds them, which the flow commands change instead.
 */
export function isArrangeableSelection(state: CanvasControllerState): boolean {
	const ids = state.selection.objectIds;
	if (ids.length === 0) {
		return false;
	}
	const firstParentId = state.objects[ids[0]]?.parentId;
	return (
		ids.every((id) => state.objects[id]?.parentId === firstParentId) &&
		!includesFlowChild(ids, state.objects)
	);
}
