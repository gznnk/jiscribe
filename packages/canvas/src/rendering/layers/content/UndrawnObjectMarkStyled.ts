import styled from "@emotion/styled";

import { theme } from "../../../foundation/theme/themeTokens";

/** Face and frame of the mark, over the object's box. It alone takes the presses. */
export const UndrawnObjectFace = styled.rect`
	fill: ${theme.objectSurface};
	fill-opacity: 0.6;
	stroke: ${theme.errorFg};
	stroke-width: 1;
	stroke-dasharray: 6 5;
	pointer-events: auto;
`;

/** The warning triangle in the middle of the mark. */
export const UndrawnObjectGlyph = styled.g`
	color: ${theme.errorFg};
	pointer-events: none;
`;
