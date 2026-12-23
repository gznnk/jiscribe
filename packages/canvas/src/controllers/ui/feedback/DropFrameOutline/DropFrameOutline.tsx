import type { BoundingBox } from "@jiscribe/geometry";
import { convertBoundingBoxToRect } from "@jiscribe/geometry";
import { memo } from "react";

import { theme } from "../../../../foundation/theme/themeTokens";

type DropFrameOutlineProps = {
	/**
	 * The rect of the canvas object a move drag would drop into (`DropFrame.bounds`),
	 * the same object for the whole drag; null while it would drop into none
	 */
	bounds: BoundingBox | null;
	/** Viewport zoom; the stroke is divided by it to stay fixed on screen */
	zoom: number;
};

const STROKE_WIDTH = 2;

const DropFrameOutlineComponent: React.FC<DropFrameOutlineProps> = ({
	bounds,
	zoom,
}) => {
	if (bounds === null) {
		return null;
	}

	return (
		<rect
			data-testid="drop-frame"
			{...convertBoundingBoxToRect(bounds)}
			fill="none"
			style={{ stroke: theme.handleAccent }}
			strokeWidth={STROKE_WIDTH / zoom}
			pointerEvents="none"
		/>
	);
};

/** Marks the canvas object that releasing the drag would put the dragged shapes into. */
export const DropFrameOutline = memo(DropFrameOutlineComponent);
