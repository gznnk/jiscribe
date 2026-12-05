import { FLOW_EMPTY_CONTENT_HEIGHT } from "@jiscribe/doc/model/objects/primitives/FlowDoc";
import { readFlowFrame } from "@jiscribe/doc/rules/flow/readFlowFrame";
import { memo } from "react";
import type React from "react";

import { FlowBox } from "./FlowBox";
import type { FlowState } from "../../../../states/objects/primitives/flow/FlowState";

const FlowComponent: React.FC<FlowState> = (state) => {
	const { cx, cy, width, height, childIds } = state;
	const left = cx - width / 2;
	const top = cy - height / 2;
	const { padding } = readFlowFrame(state);
	return (
		<FlowBox
			{...state}
			box={{ x: left, y: top, width, height }}
			placeholder={
				childIds.length === 0
					? {
							x: left + padding,
							y: top + padding,
							width: Math.max(width - 2 * padding, 0),
							height: FLOW_EMPTY_CONTENT_HEIGHT,
						}
					: null
			}
		/>
	);
};

/**
 * Draws a flow's own box (FlowBox), with a dashed placeholder the width of the room
 * inside its padding while it stacks nothing.
 */
export const Flow = memo(FlowComponent);
