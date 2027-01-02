import type { Point } from "@jiscribe/geometry";
import { Fragment, memo } from "react";

import { useCanvasTheme } from "../../../../foundation/theme/CanvasThemeContext";
import { theme } from "../../../../foundation/theme/themeTokens";
import { vertexPart } from "../../../../rendering/objects/utils/partAddress";
import { SELECTED_HANDLE_STROKE_SCALE } from "../../utils/selectedHandleStrokeScale";
import {
	VERTEX_RING_OPACITY,
	VERTEX_RING_RADIUS,
	VERTEX_RING_STROKE_WIDTH,
} from "../../utils/vertexRing";

type VertexControlsProps = {
	/**
	 * The object ID for generating control IDs.
	 */
	objectId: string;
	/**
	 * The array of vertex points to show controls for.
	 */
	points: Point[];
	/**
	 * Zoom level for adjusting handle sizes.
	 * @default 1
	 */
	zoom?: number;
	/**
	 * Index of the currently selected vertex. null if no vertex is selected.
	 * @default null
	 */
	selectedVertexIndex?: number | null;
	/**
	 * Which vertices to draw: all of them, all but the selected one, or only the
	 * selected one (nothing while none is selected). A layer splits them so that
	 * what it draws in between (insert handles, curve handles) sits above the
	 * other vertices and beneath the selected one.
	 * @default "all"
	 */
	vertexFilter?: "all" | "unselected" | "selected";
};

/**
 * VertexControls component for Polyline vertex editing.
 *
 * This is a pure render-only component that draws visual vertex handles.
 * All interaction logic should be handled by the VertexControlHandler.
 *
 * Each vertex has:
 * - data-kind="control" for GestureHandler to identify
 * - data-id=<objectId> + data-part=vertexPart(<vertexIndex>) for identifying which vertex was interacted with
 */
const VertexControlsComponent: React.FC<VertexControlsProps> = ({
	objectId,
	points,
	zoom = 1,
	selectedVertexIndex = null,
	vertexFilter = "all",
}) => {
	const { handleDimensions } = useCanvasTheme();
	const adjustedVertexRadius = handleDimensions.anchorRadius / zoom;
	const adjustedRingRadius = VERTEX_RING_RADIUS / zoom;
	const adjustedStrokeWidth = handleDimensions.anchorStrokeWidth / zoom;

	return (
		<g>
			{points.map((point, index) => {
				const isSelected = selectedVertexIndex === index;
				if (
					(vertexFilter === "unselected" && isSelected) ||
					(vertexFilter === "selected" && !isSelected)
				) {
					return null;
				}
				return (
					<Fragment key={index}>
						{isSelected && (
							<circle
								cx={point.x}
								cy={point.y}
								r={adjustedRingRadius}
								fill="none"
								strokeWidth={VERTEX_RING_STROKE_WIDTH / zoom}
								strokeOpacity={VERTEX_RING_OPACITY}
								style={{ stroke: theme.handleAccent, pointerEvents: "none" }}
							/>
						)}
						<circle
							cx={point.x}
							cy={point.y}
							r={adjustedVertexRadius}
							strokeWidth={
								isSelected
									? adjustedStrokeWidth * SELECTED_HANDLE_STROKE_SCALE
									: adjustedStrokeWidth
							}
							data-kind="control"
							data-id={objectId}
							data-part={vertexPart(index)}
							style={{
								fill: isSelected ? theme.handleAccent : theme.handleFill,
								stroke: isSelected ? theme.handleFill : theme.handleAccent,
								cursor: "move",
							}}
						/>
					</Fragment>
				);
			})}
		</g>
	);
};

export const VertexControls = memo(VertexControlsComponent);
