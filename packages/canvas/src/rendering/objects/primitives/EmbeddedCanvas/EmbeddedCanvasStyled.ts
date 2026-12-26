import styled from "@emotion/styled";

import { theme } from "../../../../foundation/theme/themeTokens";

/**
 * The embedded document's drawing: seen, never hit. Its objects carry hit areas
 * of their own that ask for the pointer, so the override reaches every element.
 */
export const EmbeddedCanvasDrawingGroup = styled.g`
	pointer-events: none;

	& * {
		pointer-events: none !important;
	}
`;

/**
 * The frame's thin outline, drawn on screen only (excluded from image export).
 * An empty frame shows nothing else, so it takes the color of the secondary text,
 * which a theme keeps readable on the page; `border` and `sliderTrack`, meant for a
 * floating surface, may nearly match it.
 */
export const EmbeddedCanvasOutline = styled.rect`
	fill: none;
	stroke: ${theme.foregroundMuted};
	stroke-width: 1;
	vector-effect: non-scaling-stroke;
	pointer-events: none;
`;

/** Transparent rectangle that receives pointer events. */
export const EmbeddedCanvasHitRect = styled.rect`
	fill: transparent;
	pointer-events: auto;

	&:focus {
		outline: none;
	}
`;
