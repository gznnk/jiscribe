import { isAltDragCopiesDiscarded } from "../../utils/uiState/isAltDragCopiesDiscarded";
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
 * Nor on the release of an Alt drag that took its copies back
 * (isAltDragCopiesDiscarded): the document is put back as it was before the
 * copy, uncommitted, so a group holding one member there was holding it before
 * the drag too, and dissolving it would change the document with no commit.
 */
export const groupStructureSettleStep: SettleStep = {
	kind: "structure",
	settle: (state, { previousState, registries }) =>
		state.history.present !== previousState.history.present ||
		isAltDragCopiesDiscarded(state, previousState)
			? state
			: dropEmptyOrSingleGroups(state, previousState, registries),
};
