import { memo } from "react";

import { theme } from "../../../../foundation/theme/themeTokens";
import type { FigureDropTarget } from "../../../CanvasTypes";

type FigureDropOutlineProps = {
	/** The open drag's drop target; null when the drag has none */
	figureDrop: FigureDropTarget | null;
	zoom: number;
};

/** Stroke width in screen px, kept whatever the zoom. */
const STROKE_WIDTH_PX = 2;

/**
 * Outlines the box of the figure a drag would drop into. Nothing is drawn while
 * the drop would land at the top level.
 */
const FigureDropOutlineComponent: React.FC<FigureDropOutlineProps> = ({
	figureDrop,
	zoom,
}) => {
	const figureId = figureDrop?.figureId ?? null;
	const box =
		figureId === null
			? undefined
			: figureDrop?.boxes.find((candidate) => candidate.figureId === figureId)
					?.box;
	if (box === undefined) {
		return null;
	}

	return (
		<rect
			data-testid="figure-drop-outline"
			x={box.left}
			y={box.top}
			width={box.right - box.left}
			height={box.bottom - box.top}
			fill="none"
			strokeWidth={STROKE_WIDTH_PX / zoom}
			pointerEvents="none"
			// The color may hold var(--jiscribe-*), so it is applied via style.
			style={{ stroke: theme.handleAccent }}
		/>
	);
};

export const FigureDropOutline = memo(FigureDropOutlineComponent);
