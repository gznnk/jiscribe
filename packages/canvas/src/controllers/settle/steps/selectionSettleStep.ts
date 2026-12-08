import { reconcileSelection } from "../../selection/writers/reconcileSelection";
import type { SettleStep } from "../SettleStepTypes";

/**
 * Core's `"view"` step: drops a part selection, or an open text edit, the
 * settled objects no longer back (reconcileSelection).
 */
export const selectionSettleStep: SettleStep = {
	kind: "view",
	settle: (state, { registries }) =>
		reconcileSelection(state, registries.objectPartKind),
};
