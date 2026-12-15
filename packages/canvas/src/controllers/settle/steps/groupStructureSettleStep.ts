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
 * Nor on a transition whose document is the one `history.present` records
 * (`source.objects` itself): a group holding one member there is part of that
 * record too, and dissolving it would change the document with no commit. The
 * release of an Alt drag that took its copies back (discardUnmovedAltDragCopies)
 * is one as long as the drag started on the recorded document; after a rewrite
 * that is no commit (REMEASURE_TEXT, a property preview) it is not, and a
 * group of one member the copies were taken out of is dissolved.
 */
export const groupStructureSettleStep: SettleStep = {
	kind: "structure",
	settle: (state, { previousState, registries }) =>
		state.history.present !== previousState.history.present ||
		state.objects === state.history.present.source.objects
			? state
			: dropEmptyOrSingleGroups(state, previousState, registries),
};
