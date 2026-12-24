import styled from "@emotion/styled";

import { theme } from "../../../../foundation/theme/themeTokens";

/**
 * The nested document's drawing: seen, never hit. Its objects carry hit areas
 * of their own that ask for the pointer, so the override reaches every element.
 */
export const NestedCanvasDrawingGroup = styled.g`
	pointer-events: none;

	& * {
		pointer-events: none !important;
	}
`;

/**
 * The frame's thin outline, drawn on screen only (excluded from image export).
 * An empty frame shows nothing else, and its drag ghost is drawn at half
 * opacity, so the gray has to read on the page: `border` nearly matches a dark
 * one.
 */
export const NestedCanvasOutline = styled.rect`
	fill: none;
	stroke: ${theme.sliderTrack};
	stroke-width: 1;
	vector-effect: non-scaling-stroke;
	pointer-events: none;
`;

/** Transparent rectangle that receives pointer events. */
export const NestedCanvasHitRect = styled.rect`
	fill: transparent;
	pointer-events: auto;

	&:focus {
		outline: none;
	}
`;
