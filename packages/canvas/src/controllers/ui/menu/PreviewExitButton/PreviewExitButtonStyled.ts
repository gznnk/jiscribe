import styled from "@emotion/styled";

import { theme } from "../../../../foundation/theme/themeTokens";
import {
	FLOATING_BAR_INSET,
	TOOLBAR_BUTTON_SIZE,
	TOOLBAR_PILL_HEIGHT,
} from "../floatingBarLayout";
import { floatingBarStyles } from "../floatingBarStyles";
import {
	TOOLBAR_BUTTON_TRANSITION,
	toolbarPressedStyles,
} from "../Toolbar/ToolbarStyled";

/**
 * The preview's exit, floating over the viewport's top right corner where the
 * top-right pill sits outside preview. The button is the whole element: no
 * margin or wrapper that a press could land on without leaving. Square, as
 * tall as a top-bar pill, so the icon sits where it does in the pill and does
 * not move as the look changes.
 *
 * At rest only the icon is drawn, faint. While hovered or keyboard-focused it
 * takes the floating bars' pill look (floatingBarStyles) with the icon opaque
 * and its face (PreviewExitButtonFace) pressed, as a toggle that is on, so it
 * does not read as the toggle that enters the preview. Where nothing can
 * hover, the icon rests less faint and that look comes back only with keyboard
 * focus, so a tap leaves no lingering `:hover` look.
 */
export const PreviewExitButtonRoot = styled.button`
	position: absolute;
	top: ${FLOATING_BAR_INSET}px;
	right: ${FLOATING_BAR_INSET}px;
	${floatingBarStyles}
	justify-content: center;
	width: ${TOOLBAR_PILL_HEIGHT}px;
	height: ${TOOLBAR_PILL_HEIGHT}px;
	margin: 0;
	color: ${theme.iconForeground};
	line-height: 1;
	cursor: pointer;
	transition:
		background-color ${TOOLBAR_BUTTON_TRANSITION},
		border-color ${TOOLBAR_BUTTON_TRANSITION},
		box-shadow ${TOOLBAR_BUTTON_TRANSITION};

	svg {
		color: ${theme.iconForeground};
		transition: opacity ${TOOLBAR_BUTTON_TRANSITION};
	}

	&:focus-visible > span {
		${toolbarPressedStyles}
	}

	/* The pill look is floatingBarStyles above; these take it away at rest. */
	@media (hover: hover) {
		&:hover > span {
			${toolbarPressedStyles}
		}

		&:not(:hover):not(:focus-visible) {
			border-color: transparent;
			background-color: transparent;
			box-shadow: none;
		}

		&:not(:hover):not(:focus-visible) svg {
			opacity: 0.25;
		}
	}

	@media (hover: none) {
		&:not(:focus-visible) {
			border-color: transparent;
			background-color: transparent;
			box-shadow: none;
		}

		&:not(:focus-visible) svg {
			opacity: 0.5;
		}
	}
`;

/**
 * The exit's face: the box around the icon, a toolbar button's size, that
 * takes a toolbar toggle's pressed look while PreviewExitButtonRoot shows as a
 * pill. The root's only child.
 */
export const PreviewExitButtonFace = styled.span`
	display: flex;
	align-items: center;
	justify-content: center;
	box-sizing: border-box;
	width: ${TOOLBAR_BUTTON_SIZE}px;
	height: ${TOOLBAR_BUTTON_SIZE}px;
	border: 1px solid transparent;
	border-radius: ${theme.radius};
	transition:
		background-color ${TOOLBAR_BUTTON_TRANSITION},
		border-color ${TOOLBAR_BUTTON_TRANSITION};
`;
