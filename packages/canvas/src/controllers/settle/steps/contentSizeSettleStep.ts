import { reconcileObjectContentSizes } from "../../utils/reconcileObjectContentSizes";
import type { SettleStep } from "../SettleStepTypes";

/**
 * Core's `"content"` step: each changed object's box measured by its type's
 * content resizer (reconcileObjectContentSizes). Ungated by commits: a stale
 * box clips the text it holds, mid-drag included.
 */
export const contentSizeSettleStep: SettleStep = {
	kind: "content",
	settle: (state, { previousState, registries, forceRemeasure }) =>
		reconcileObjectContentSizes(
			state,
			previousState,
			registries.objectContentResizer,
			forceRemeasure,
		),
};
