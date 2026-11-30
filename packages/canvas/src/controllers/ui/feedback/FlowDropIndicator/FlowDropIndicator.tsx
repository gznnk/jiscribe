import { memo } from "react";

import { theme } from "../../../../foundation/theme/themeTokens";
import type { FlowDropTarget } from "../../../CanvasTypes";

type FlowDropIndicatorProps = {
	/** Where the move or stencil drag would drop now; null draws nothing. */
	target: FlowDropTarget | null;
	zoom: number;
};

/** Width of the flow's outline and of the insertion line, in screen px. */
const OUTLINE_WIDTH_PX = 1;
const LINE_WIDTH_PX = 2;

/**
 * Shows where a move drag, or a drag off the StencilLibrary, would drop into a
 * flow if released now: the flow's
 * outline, drawn as when it is selected or hovered, and the insertion line across
 * the room inside its padding at the place the objects would go. Transient, like
 * the snap guides: it rides on the drag and goes with it.
 */
const FlowDropIndicatorComponent: React.FC<FlowDropIndicatorProps> = ({
	target,
	zoom,
}) => {
	if (target === null) {
		return null;
	}
	const { flowBox } = target;
	return (
		<g pointerEvents="none">
			<rect
				data-testid="flow-drop-target"
				data-flow-id={target.flowId}
				x={flowBox.x}
				y={flowBox.y}
				width={flowBox.width}
				height={flowBox.height}
				fill="none"
				strokeWidth={OUTLINE_WIDTH_PX / zoom}
				// The color may hold var(--jiscribe-*), so it is applied via style.
				style={{ stroke: theme.accent }}
			/>
			<line
				data-testid="flow-drop-line"
				data-index={target.index}
				x1={target.lineLeft}
				y1={target.lineY}
				x2={target.lineRight}
				y2={target.lineY}
				strokeWidth={LINE_WIDTH_PX / zoom}
				strokeLinecap="round"
				style={{ stroke: theme.accent }}
			/>
		</g>
	);
};

export const FlowDropIndicator = memo(FlowDropIndicatorComponent);
