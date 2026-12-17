import { memo } from "react";

import type { DragRect } from "../../../CanvasTypes";

type MarqueeRectProps = {
	/** The marquee being dragged; null when none is */
	rect: DragRect | null;
	/** Viewport zoom; stroke, dashes and corner radius are divided by it to stay fixed on screen */
	zoom: number;
};

const FILL = "rgba(107, 114, 128, 0.06)";
const STROKE = "#6b7280";
const STROKE_WIDTH = 1.5;
const DASH_LENGTH = 5;
const DASH_GAP = 3;
const BORDER_RADIUS = 2;

const MarqueeRectComponent: React.FC<MarqueeRectProps> = ({ rect, zoom }) => {
	if (!rect) {
		return null;
	}

	const x = Math.min(rect.startX, rect.endX);
	const y = Math.min(rect.startY, rect.endY);
	const width = Math.abs(rect.endX - rect.startX);
	const height = Math.abs(rect.endY - rect.startY);
	const radius = BORDER_RADIUS / zoom;

	return (
		<rect
			data-testid="marquee-rect"
			x={x}
			y={y}
			width={width}
			height={height}
			fill={FILL}
			stroke={STROKE}
			strokeWidth={STROKE_WIDTH / zoom}
			strokeDasharray={`${DASH_LENGTH / zoom}, ${DASH_GAP / zoom}`}
			rx={radius}
			ry={radius}
			pointerEvents="none"
		/>
	);
};

export const MarqueeRect = memo(MarqueeRectComponent);
