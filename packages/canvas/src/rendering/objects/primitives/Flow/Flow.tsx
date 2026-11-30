import { FLOW_EMPTY_CONTENT_HEIGHT } from "@jiscribe/doc/model/objects/primitives/flow/calcFlowLayout";
import { readFlowSpacing } from "@jiscribe/doc/model/objects/primitives/flow/FlowDoc";
import { memo } from "react";
import type React from "react";

import { FlowBoxRect, FlowPlaceholderRect } from "./FlowStyled";
import type { FlowState } from "../../../../states/objects/primitives/flow/FlowState";
import { resolveAutoColor } from "../../utils/resolveAutoColor";

const FlowComponent: React.FC<FlowState> = (state) => {
	const { id, cx, cy, width, height, fill, fillOpacity, childIds } = state;
	const left = cx - width / 2;
	const top = cy - height / 2;
	const { padding } = readFlowSpacing(state);
	return (
		<g>
			<FlowBoxRect
				data-kind="object"
				data-id={id}
				x={left}
				y={top}
				width={width}
				height={height}
				tabIndex={0}
				style={{
					fill:
						fill === undefined
							? "transparent"
							: resolveAutoColor(fill, "surface"),
					fillOpacity: fill === undefined ? undefined : fillOpacity,
				}}
			/>
			{childIds.length === 0 && (
				<FlowPlaceholderRect
					x={left + padding}
					y={top + padding}
					width={Math.max(width - 2 * padding, 0)}
					height={FLOW_EMPTY_CONTENT_HEIGHT}
				/>
			)}
		</g>
	);
};

/**
 * Renders a flow's own box — its fill, and a dashed placeholder the width of the
 * room inside its padding while it stacks nothing. Its children are drawn after
 * it, over it, by the objects renderer.
 */
export const Flow = memo(FlowComponent);
