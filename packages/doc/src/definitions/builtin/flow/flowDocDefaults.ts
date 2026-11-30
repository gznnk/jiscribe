import type { ObjectDoc } from "../../../model/objects/base/ObjectDoc";
import {
	FLOW_DEFAULT_GAP,
	FLOW_DEFAULT_PADDING,
	type FlowDoc,
} from "../../../model/objects/primitives/FlowDoc";
import { calcFlowLayout } from "../../../rules/stacking/calcFlowLayout";

/** `width` a new flow is created at, in px. */
const FLOW_DEFAULT_WIDTH = 720;

/** The creation defaults: an empty column, its height the one settleFlows derives for it. */
export const FLOW_DOC_DEFAULTS: Omit<FlowDoc, "id"> = {
	type: "flow",
	x: 0,
	y: 0,
	width: FLOW_DEFAULT_WIDTH,
	height: calcFlowLayout(
		{
			x: 0,
			y: 0,
			width: FLOW_DEFAULT_WIDTH,
			padding: FLOW_DEFAULT_PADDING,
			gap: FLOW_DEFAULT_GAP,
		},
		[],
	).height,
	padding: FLOW_DEFAULT_PADDING,
	gap: FLOW_DEFAULT_GAP,
	children: [] as ObjectDoc[],
} as const as FlowDoc;
