import type { ObjectState } from "../../../states/objects/base/ObjectState";
import type { CanvasDrag, DragStartSnapshot } from "../../CanvasTypes";

/**
 * The drag every drag starts as (handleGesture's dragStart) and a cancelled one
 * drops back to (CANCEL_DRAG): no handler's kind, no feedback, no edge scroll.
 * It keeps "a drag is under way" true until release; the handler the drag
 * reaches names it through claimDrag.
 *
 * @param startSnapshot - Kept by reference: the snapshot frozen at dragStart,
 *   which a cancelled drag carries over rather than retaking mid-drag
 * @param objectsBeforeDrag - Kept by reference: `objects` of the state the drag
 *   opens on, or the cancelled drag's own (`CanvasDrag.objectsBeforeDrag`)
 * @returns A drag of kind `"inert"`
 */
export const createInertDrag = (
	startSnapshot: DragStartSnapshot,
	objectsBeforeDrag: Record<string, ObjectState>,
): CanvasDrag => ({
	kind: "inert",
	startSnapshot,
	objectsBeforeDrag,
	snapFeedback: null,
	axisLockFeedback: null,
	edgeScrollEnabled: false,
});
