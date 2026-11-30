import {
	FLOW_DEFAULT_GAP,
	FLOW_DEFAULT_PADDING,
} from "../../model/objects/primitives/FlowDoc";

/**
 * The spacing a flow is stacked with, its own where it states a finite number
 * and the default where it does not.
 *
 * @param flow - Any flow doc, read as a plain record; a `padding` or `gap` that is not a finite number reads as the default
 */
export const readFlowSpacing = (
	flow: Readonly<Record<string, unknown>>,
): { padding: number; gap: number } => ({
	padding:
		typeof flow.padding === "number" && Number.isFinite(flow.padding)
			? flow.padding
			: FLOW_DEFAULT_PADDING,
	gap:
		typeof flow.gap === "number" && Number.isFinite(flow.gap)
			? flow.gap
			: FLOW_DEFAULT_GAP,
});
