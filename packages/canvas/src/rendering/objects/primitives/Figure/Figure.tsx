import { memo } from "react";
import type React from "react";

import type { FigureState } from "../../../../states/objects/primitives/figure/FigureState";
import { readWordFigureCanvas } from "../../../../states/objects/primitives/figure/wordFigurePack";
import { FlowBox } from "../Flow/FlowBox";

const FigureComponent: React.FC<FigureState> = (state) => {
	const { cx, cy, width, height, childIds } = state;
	const box = { x: cx - width / 2, y: cy - height / 2, width, height };
	return (
		<FlowBox
			{...state}
			box={box}
			placeholder={
				childIds.length === 0 && readWordFigureCanvas(state)?.bounds == null
					? box
					: null
			}
		/>
	);
};

/**
 * Draws a figure's own box as a flow's is drawn (FlowBox), with a dashed placeholder
 * on that very box while it holds nothing, a figure having no padding.
 */
export const Figure = memo(FigureComponent);
