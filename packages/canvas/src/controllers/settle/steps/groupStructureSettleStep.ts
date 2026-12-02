import { dropEmptyOrSingleGroups } from "../../utils/dropEmptyOrSingleGroups";
import type { SettleStep } from "../SettleStepTypes";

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
 */
export const groupStructureSettleStep: SettleStep = {
	kind: "structure",
	settle: (state, { previousState, registries }) =>
		state.history.present !== previousState.history.present
			? state
			: dropEmptyOrSingleGroups(state, previousState, registries),
};
