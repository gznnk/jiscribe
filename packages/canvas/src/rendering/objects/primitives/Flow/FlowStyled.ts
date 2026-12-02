import styled from "@emotion/styled";

import { theme } from "../../../../foundation/theme/themeTokens";

/**
 * The flow's own box: its fill, and the surface that takes a press on the room its
 * children leave (the padding, the gaps, beside a narrow child). The outline is
 * drawn only under the pointer; the selection frame draws it while selected.
 */
export const FlowBoxRect = styled.rect`
	pointer-events: auto;
	cursor: grab;
	stroke: transparent;
	stroke-width: 1;
	vector-effect: non-scaling-stroke;

	&:hover {
		stroke: ${theme.accent};
	}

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
