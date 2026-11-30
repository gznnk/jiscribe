import { FLOW_DOC_DEFAULTS } from "./flowDocDefaults";
import { createFrameObjectFactory } from "../../factories/createFrameObjectFactory";

/**
 * Factory for creating an empty flow. The height it is created at is replaced
 * by the derived one the first time the flow is settled (settleFlows).
 */
export const FlowObjectFactory = createFrameObjectFactory(FLOW_DOC_DEFAULTS);
