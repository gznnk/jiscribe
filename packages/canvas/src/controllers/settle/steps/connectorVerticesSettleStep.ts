import { reconcileConnectorVerticesIfCommitted } from "../../utils/reconcileConnectorVertices";
import type { SettleStep } from "../SettleStepTypes";

/**
 * The connector type's `"dependents"` settle step (its `settleSteps`): the
 * vertices aligned once the shapes they join have settled, on a committing
 * transition only (reconcileConnectorVerticesIfCommitted).
 */
export const connectorVerticesSettleStep: SettleStep = {
	kind: "dependents",
	settle: (state, { previousState, registries }) =>
		reconcileConnectorVerticesIfCommitted(state, previousState, registries),
};
