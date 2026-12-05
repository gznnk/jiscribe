import styled from "@emotion/styled";

import { theme } from "../../../../foundation/theme/themeTokens";
import type { FillPaintProps, StrokePaintProps } from "../../utils/shapePaint";
import { fillPaint, strokePaint } from "../../utils/shapePaint";

/**
 * The flow's own box: its fill and border, and the surface that takes a press on
 * the room its children leave (the padding, the gaps, beside a narrow child).
 */
export const FlowBoxRect = styled.rect<StrokePaintProps & FillPaintProps>`
	${strokePaint}
	${fillPaint}
	pointer-events: auto;
	cursor: grab;

	&:focus {
		outline: none;
	}
`;

/** Where the first child of an empty flow would be stacked, so the column reads as a place to put something. */
export const FlowPlaceholderRect = styled.rect`
	fill: none;
	stroke: ${theme.objectInk};
	stroke-opacity: 0.35;
	stroke-width: 1;
	stroke-dasharray: 6 5;
	vector-effect: non-scaling-stroke;
	pointer-events: none;
`;
