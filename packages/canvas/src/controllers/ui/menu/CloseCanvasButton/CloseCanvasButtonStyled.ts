import styled from "@emotion/styled";

import { theme } from "../../../../foundation/theme/themeTokens";
import { FLOATING_BAR_INSET, TOOLBAR_PILL_HEIGHT } from "../floatingBarLayout";
import { floatingBarStyles } from "../floatingBarStyles";

/**
 * A top-bar pill holding one button, where the top left pill sits on a canvas that
 * has a bar. The button is the whole element, so no press on the pill misses it.
 */
export const CloseCanvasButtonRoot = styled.button`
	position: absolute;
	top: ${FLOATING_BAR_INSET}px;
	left: ${FLOATING_BAR_INSET}px;
	${floatingBarStyles}
	justify-content: center;
	width: ${TOOLBAR_PILL_HEIGHT}px;
	height: ${TOOLBAR_PILL_HEIGHT}px;
	margin: 0;
	color: ${theme.iconForeground};
	line-height: 1;
	cursor: pointer;

	&:hover {
		background-color: ${theme.surfaceHover};
	}
`;
