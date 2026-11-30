import { FLOW_DOC_DEFAULTS } from "./FlowDoc";
import { createFrameObjectFactory } from "../../utils/createFrameObjectFactory";

/**
 * Factory for creating an empty flow. The height it is created at is replaced
 * by the derived one the first time the flow is settled (settleFlows).
 */
export const FlowObjectFactory = createFrameObjectFactory(FLOW_DOC_DEFAULTS);
