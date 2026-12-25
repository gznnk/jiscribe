import styled from "@emotion/styled";

import { theme } from "../../../foundation/theme/themeTokens";

/**
 * Frame of the mark, over the object's box. It alone takes the presses, inside it too:
 * `all`, since `auto` leaves out a face that has no fill.
 */
export const UndrawnObjectFrame = styled.rect`
	fill: none;
	stroke: ${theme.foregroundMuted};
	stroke-width: 1;
	stroke-dasharray: 6 5;
	pointer-events: all;
`;

/** The warning triangle in the middle of the mark. */
export const UndrawnObjectGlyph = styled.g`
	color: ${theme.foregroundMuted};
	pointer-events: none;
`;
