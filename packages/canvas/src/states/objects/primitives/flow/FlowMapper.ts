import type { FlowDoc } from "@jiscribe/doc/model/objects/primitives/FlowDoc";
import {
	FLOW_MIN_INNER_WIDTH,
	FLOW_MIN_WIDTH,
	FlowFeatures,
} from "@jiscribe/doc/model/objects/primitives/FlowDoc";
import { roundDocRect } from "@jiscribe/doc/rules/rounding/roundDocNumbers";
import { calcFlowLayout } from "@jiscribe/doc/rules/stacking/calcFlowLayout";
import { readFlowSpacing } from "@jiscribe/doc/rules/stacking/readFlowSpacing";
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

/** The fields a flow carries beyond its style and its box, passed as they are when the doc states them. */
const FLOW_SPACING_KEYS = ["padding", "gap"] as const;

/**
 * Narrowest width a flow of this padding may be resized to: the type's floor, or
 * the width that leaves FLOW_MIN_INNER_WIDTH inside the padding, whichever is wider.
 *
 * @param padding - The flow's padding as read (readFlowSpacing), in px
 */
export const calcFlowMinWidth = (padding: number): number =>
	Math.max(FLOW_MIN_WIDTH, 2 * padding + FLOW_MIN_INNER_WIDTH);

/**
 * Converts FlowDoc to FlowState. The children are CanvasMapper's to map, and the
 * height and the children's places are derived after them, so a doc stating no
 * height starts at an empty flow's.
 */
export const flowToState: DocToStateMapper<FlowDoc, FlowState> = (doc) => {
	const record: Record<string, unknown> = doc;
	const { padding, gap } = readFlowSpacing(record);
	const height =
		typeof doc.height === "number"
			? doc.height
			: calcFlowLayout(
					{ x: doc.x, y: doc.y, width: doc.width, padding, gap },
					[],
				).height;
	return rebrand<FlowState>({
		...ObjectMapper.toState(doc),
		...pick(record, FLOW_STYLE_KEYS),
		...pick(record, FLOW_SPACING_KEYS),
		...convertRectToFrame({ x: doc.x, y: doc.y, width: doc.width, height }),
		type: "flow",
		rotation: 0,
		scaleX: 1,
		scaleY: 1,
		minWidth: calcFlowMinWidth(padding),
		childIds: [],
	});
};

/**
 * Converts FlowState to FlowDoc. The children are CanvasMapper's to fill in; the
 * height is always written, being derived and written back as derived.
 */
export const flowToDoc: StateToDocMapper<FlowState, FlowDoc> = (state) => {
	const record: Record<string, unknown> = state;
	return rebrand<FlowDoc>({
		...ObjectMapper.toDoc(state),
		...pick(record, FLOW_STYLE_KEYS),
		...pick(record, FLOW_SPACING_KEYS),
		...roundDocRect(convertFrameToRect(state)),
		type: "flow",
		children: [],
	});
};
