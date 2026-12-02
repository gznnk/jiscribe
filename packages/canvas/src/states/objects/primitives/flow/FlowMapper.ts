import { calcFlowDocBounds } from "@jiscribe/doc/definitions/builtin/flow/calcFlowDocBounds";
import type { FlowDoc } from "@jiscribe/doc/model/objects/primitives/FlowDoc";
import {
	calcFlowMinWidth,
	FlowFeatures,
} from "@jiscribe/doc/model/objects/primitives/FlowDoc";
import { readFlowFrame } from "@jiscribe/doc/rules/flow/readFlowFrame";
import { roundDocRect } from "@jiscribe/doc/rules/rounding/roundDocNumbers";
import { collectStyleKeys } from "@jiscribe/doc/rules/style/collectStyleKeys";
import { convertFrameToRect, convertRectToFrame } from "@jiscribe/geometry";

import type { FlowState } from "./FlowState";
import type {
	DocToStateMapper,
	StateToDocMapper,
} from "../../base/MapperTypes";
import { ObjectMapper } from "../../base/ObjectMapper";
import { rebrand } from "../../utils/rebrand";
import { pick } from "../../utils/stylePassthrough";

/** The style fields a flow holds, passed between doc and state as they are. */
const FLOW_STYLE_KEYS = collectStyleKeys(FlowFeatures);

/** The spacing fields a flow passes as they are when the doc states them. */
const FLOW_SPACING_KEYS = ["padding", "gap"] as const;

/**
 * The `minWidth` a flow's state carries: what its padding in effect leaves room
 * for (calcFlowMinWidth), the default padding when it states none. What the
 * mapper writes and what a pasted state must hold (isValidFlowState).
 *
 * @param flow - A flow's doc or state; only `padding` is read
 */
export const readFlowMinWidth = (
	flow: Readonly<Record<string, unknown>>,
): number => calcFlowMinWidth(readFlowFrame(flow).padding);

/**
 * Converts FlowDoc to FlowState. The children are CanvasMapper's to map. The box
 * is the doc's own (calcFlowDocBounds): the canvas lays a document out before
 * mapping it, so its `height` is the laid-out one by then.
 */
export const flowToState: DocToStateMapper<FlowDoc, FlowState> = (doc) => {
	const record: Record<string, unknown> = doc;
	return rebrand<FlowState>({
		...ObjectMapper.toState(doc),
		...pick(record, FLOW_STYLE_KEYS),
		...pick(record, FLOW_SPACING_KEYS),
		...convertRectToFrame(calcFlowDocBounds(record)),
		type: FlowFeatures.type,
		rotation: 0,
		scaleX: 1,
		scaleY: 1,
		minWidth: readFlowMinWidth(record),
		childIds: [],
	});
};

/**
 * Converts FlowState to FlowDoc. The children are CanvasMapper's to fill in; the
 * height is written as laid out, a reader laying it out again anyway.
 */
export const flowToDoc: StateToDocMapper<FlowState, FlowDoc> = (state) => {
	const record: Record<string, unknown> = state;
	return rebrand<FlowDoc>({
		...ObjectMapper.toDoc(state),
		...pick(record, FLOW_STYLE_KEYS),
		...pick(record, FLOW_SPACING_KEYS),
		...roundDocRect(convertFrameToRect(state)),
		type: FlowFeatures.type,
		children: [],
	});
};
