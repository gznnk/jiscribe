import type { SettleStep } from "../SettleStepTypes";
import { dropEmptyOrSingleGroups } from "../utils/dropEmptyOrSingleGroups";

/**
 * The group type's `"structure"` settle step (its `settleSteps`): removes the
 * groups an edit emptied and dissolves the ones it left with one member
 * (dropEmptyOrSingleGroups).
 *
 * Not on a transition that adopted a history entry whole (undo, redo, revert):
 * a group holding one member there is part of what was recorded, and dissolving
 * it would put the canvas apart from the entry it saves. Told apart by
 * `history.present` having moved, which only adoption does before the reducer
 * records the transition, after the settling (recordHistoryIfNeeded).
 *
 * Nor on a transition that leaves a drag's document the record it opened on
 * (`CanvasDrag.objectsBeforeDrag` itself): a group holding one member there was
 * holding it before the drag, which changed nothing in this document. Two
 * releases of an Alt drag are such: the one that took its copies back
 * (discardUnmovedAltDragCopies), and the one that dropped them into another
 * canvas object (dropSelectionIntoFrame). Read from the transition's own result,
 * not from what an earlier step of the kind left.
 */
export const groupStructureSettleStep: SettleStep = {
	kind: "structure",
	settle: (state, { previousState, transitionResult, registries }) =>
		state.history.present !== previousState.history.present ||
		transitionResult.objects === previousState.drag?.objectsBeforeDrag
			? state
			: dropEmptyOrSingleGroups(state, previousState, registries),
};
