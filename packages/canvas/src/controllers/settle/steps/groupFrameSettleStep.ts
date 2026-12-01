import { fitGroupFrames } from "../../utils/fitGroupFrames";
import type { SettleStep } from "../SettleStepTypes";

/**
 * The group type's `"frame"` settle step (its `settleSteps`): fits the frames
 * of the groups an edit reached (fitGroupFrames), against a baseline that
 * depends on the drag:
 *
 * - Mid-drag, against the transition's own result (`transitionResult`): only
 *   what the steps before this one rewrote (a box re-measured from its
 *   content) refits the groups above it. What the drag itself moves leaves
 *   them as they stood at its start; a single group being transformed fits its
 *   own frame in the handler (updateSingleGroupBounds).
 * - On the transition that closes a drag, against the objects the drag
 *   started from (`startSnapshot.objects`): the release need not rewrite
 *   anything the previous frame had not, so what the whole drag changed is
 *   settled there.
 * - Otherwise, against `previousState`.
 *
 * Runs on undo and redo as on any edit; an entry is recorded after the
 * settling, so its frames are normally fitted already and stay the same
 * objects.
 */
export const groupFrameSettleStep: SettleStep = {
	kind: "frame",
	settle: (state, { previousState, transitionResult }) => {
		if (state.drag !== null) {
			return fitGroupFrames(state, transitionResult.objects);
		}
		if (previousState.drag !== null) {
			return fitGroupFrames(state, previousState.drag.startSnapshot.objects);
		}
		return fitGroupFrames(state, previousState.objects);
	},
};
