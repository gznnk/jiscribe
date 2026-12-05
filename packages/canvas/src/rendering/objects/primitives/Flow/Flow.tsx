import { FLOW_EMPTY_CONTENT_HEIGHT } from "@jiscribe/doc/model/objects/primitives/FlowDoc";
import { readFlowFrame } from "@jiscribe/doc/rules/flow/readFlowFrame";
import { memo } from "react";
import type React from "react";

import { FlowBoxRect, FlowPlaceholderRect } from "./FlowStyled";
import type { FlowState } from "../../../../states/objects/primitives/flow/FlowState";
import { useObjectShapeStyleDefaultsRegistry } from "../../registry/ObjectShapeStyleDefaultsRegistryContext";
import { getStrokeDasharray } from "../../utils/getStrokeDasharray";
import { resolveAutoColor } from "../../utils/resolveAutoColor";

const FlowComponent: React.FC<FlowState> = (state) => {
	const {
		id,
		type,
		cx,
		cy,
		width,
		height,
		fill,
		fillOpacity,
		stroke,
		strokeWidth,
		strokeDashType,
		strokeOpacity,
		childIds,
	} = state;
	const left = cx - width / 2;
	const top = cy - height / 2;
	const { padding } = readFlowFrame(state);
	// Only the stroke is resolved through the type's defaults (FLOW_DOC_DEFAULTS:
	// none): a flow stating no fill keeps drawing none rather than the shared one.
	const strokeStyle = useObjectShapeStyleDefaultsRegistry().resolveShapeStyle(
		type,
		{ stroke, strokeWidth, strokeDashType, strokeOpacity },
	);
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
				strokeColor={resolveAutoColor(strokeStyle.stroke, "ink")}
				strokeAlpha={strokeStyle.strokeOpacity}
				strokeWidth={strokeStyle.strokeWidth}
				strokeDasharray={getStrokeDasharray(
					strokeStyle.strokeDashType,
					strokeStyle.strokeWidth,
				)}
				fillColor={
					fill === undefined ? "transparent" : resolveAutoColor(fill, "surface")
				}
				fillAlpha={fill === undefined ? undefined : fillOpacity}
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
 * Draws a flow's own box — its fill, its border on the box edge (none unless the
 * document states a `stroke`), and a dashed placeholder the width of the room
 * inside its padding while it stacks nothing. Its children are drawn after it,
 * over it, by the objects renderer.
 */
export const Flow = memo(FlowComponent);
