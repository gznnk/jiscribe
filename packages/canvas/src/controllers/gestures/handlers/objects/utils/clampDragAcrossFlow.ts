import { readFlowFrame } from "@jiscribe/doc/rules/flow/readFlowFrame";

import { isFlowState } from "../../../../../states/objects/primitives/flow/FlowState";
import type { DragStartSnapshot } from "../../../../CanvasTypes";

/**
 * The distance across a flow's child may be dragged by, held so the child stays
 * within the room inside the flow's padding: what the flow would bring it back to
 * on release (calcFlowLayout), so the drag never shows a place the drop does not
 * keep. A child as wide as that room or wider stays on its left side.
 *
 * @param deltaX - The drag's distance across, world units, from where the drag started
 * @param childId - The dragged child, a direct child of a flow
 * @param snapshot - The drag's start snapshot: the child's and the flow's boxes are read from its `bboxes`, the flow's padding from its `objects`
 * @returns `deltaX` when it keeps the child inside, the nearer limit otherwise; `deltaX` as is when the boxes are missing
 */
export const clampDragAcrossFlow = (
	deltaX: number,
	childId: string,
	snapshot: DragStartSnapshot,
): number => {
	const parentId = snapshot.objects[childId]?.parentId;
	const flow = parentId === undefined ? undefined : snapshot.objects[parentId];
	const childBox = snapshot.bboxes[childId];
	const flowBox =
		parentId === undefined ? undefined : snapshot.bboxes[parentId];
	if (!isFlowState(flow) || childBox === undefined || flowBox === undefined) {
		return deltaX;
	}
	const { padding } = readFlowFrame(flow);
	const innerLeft = flowBox.left + padding;
	const innerRight = flowBox.right - padding;
	const minDeltaX = innerLeft - childBox.left;
	const maxDeltaX = Math.max(
		minDeltaX,
		innerRight - (childBox.right - childBox.left) - childBox.left,
	);
	return Math.min(Math.max(deltaX, minDeltaX), maxDeltaX);
};
