import type { PolyVertex } from "@jiscribe/geometry";
import { Fragment, memo } from "react";

import { useCanvasTheme } from "../../../../foundation/theme/CanvasThemeContext";
import { theme } from "../../../../foundation/theme/themeTokens";
import {
	formatVertexHandleAction,
	vertexHandleKeyOf,
	type VertexHandleSide,
} from "../../../gestures/handlers/controls/vertex/vertexHandleAction";

/** Side of a handle's square knob, as a multiple of the vertex knob's radius (`anchorRadius`). */
const HANDLE_KNOB_SIZE_RATIO = 1.5;

const HANDLE_SIDES: readonly VertexHandleSide[] = ["in", "out"];

type VertexHandleControlsProps = {
	/**
	 * The object ID for generating control IDs.
	 */
	objectId: string;
	/**
	 * The vertex whose handles to draw, in world coordinates; a handle it does
	 * not hold draws nothing, one of zero offset a knob on the vertex.
	 */
	vertex: PolyVertex;
	/**
	 * Index of `vertex` in the shape's `points`, written into each knob's action.
	 */
	vertexIndex: number;
	/**
	 * Zoom level for adjusting handle sizes.
	 * @default 1
	 */
	zoom?: number;
};

/**
 * The curve handles of one polygon or polyline vertex: a line from the vertex to
 * each handle's tip, and a square knob at the tip. A pure render-only component;
 * VertexHandleDragHandler takes the knobs.
 *
 * Each knob has:
 * - data-kind="control" for GestureHandler to identify
 * - data-id=<objectId> + data-action=formatVertexHandleAction(<vertexIndex>, <side>)
 */
const VertexHandleControlsComponent: React.FC<VertexHandleControlsProps> = ({
	objectId,
	vertex,
	vertexIndex,
	zoom = 1,
}) => {
	const { handleDimensions } = useCanvasTheme();
	const knobSize =
		(handleDimensions.anchorRadius * HANDLE_KNOB_SIZE_RATIO) / zoom;
	const strokeWidth = handleDimensions.anchorStrokeWidth / zoom;

	return (
		<g>
			{HANDLE_SIDES.map((side) => {
				const offset = vertex[vertexHandleKeyOf(side)];
				if (offset === undefined) {
					return null;
				}
				const tipX = vertex.x + offset.x;
				const tipY = vertex.y + offset.y;
				return (
					<Fragment key={side}>
						<line
							x1={vertex.x}
							y1={vertex.y}
							x2={tipX}
							y2={tipY}
							strokeWidth={strokeWidth}
							style={{ stroke: theme.handleAccent, pointerEvents: "none" }}
						/>
						<rect
							x={tipX - knobSize / 2}
							y={tipY - knobSize / 2}
							width={knobSize}
							height={knobSize}
							strokeWidth={strokeWidth}
							data-kind="control"
							data-id={objectId}
							data-action={formatVertexHandleAction(vertexIndex, side)}
							style={{
								fill: theme.handleFill,
								stroke: theme.handleAccent,
								cursor: "move",
							}}
						/>
					</Fragment>
				);
			})}
		</g>
	);
};

export const VertexHandleControls = memo(VertexHandleControlsComponent);
