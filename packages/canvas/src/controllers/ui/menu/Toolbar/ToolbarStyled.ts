import { css } from "@emotion/react";
import styled from "@emotion/styled";

import { theme } from "../../../../foundation/theme/themeTokens";
import { FLOATING_BAR_INSET, TOOLBAR_BUTTON_SIZE } from "../floatingBarLayout";
import { floatingBarStyles } from "../floatingBarStyles";

/**
 * Duration and easing of a toolbar button's look changing (hover, pressed),
 * written after the property in a `transition`.
 */
export const TOOLBAR_BUTTON_TRANSITION =
	"0.2s cubic-bezier(0.645, 0.045, 0.355, 1)";

/**
 * Container for the full-width integrated toolbar pinned to the top, the form
 * the bar takes while the chrome is expanded (see ToolbarPill for the other).
 * Holds the sections in order, the `align: "start"` ones packed left and the
 * `align: "end"` ones right.
 *
 * Laid out as the first child of CanvasRoot (a flex column), stacked above the
 * canvas area (occupying space rather than overlaying it). The bottom border is
 * its only separation from what sits below.
 *
 * Overflow stays `visible`, so a bar too wide for the canvas runs off its edge.
 * Scrolling it is not an option while the category flyout hangs below the bar:
 * a non-visible overflow on either axis makes the other one `auto` as well, and
 * the flyout would be clipped away. Narrow layouts wait for the overflow menu.
 */
export const ToolbarContainer = styled.div`
	position: relative;
	/* Odd, so the bottom border leaves an even height inside and a button
	   centred in it sits on a whole pixel, its icon sharp. */
	flex: 0 0 41px;
	width: 100%;
	box-sizing: border-box;
	display: flex;
	flex-direction: row;
	align-items: center;
	padding: 0 8px;
	gap: 4px;
	background-color: ${theme.surface};
	border-bottom: 1px solid ${theme.border};
	pointer-events: auto;
	user-select: none;
`;

/**
 * One of the two pills the toolbar collapses into while the chrome is
 * collapsed, floating over a top corner of the viewport with the stencil
 * bar's look. Positioned inside the viewport like the stencil bar, so it
 * covers the canvas instead of shrinking it; a wheel over it reaches the
 * canvas.
 */
export const ToolbarPill = styled.div<{ edge: "start" | "end" }>`
	position: absolute;
	top: ${FLOATING_BAR_INSET}px;
	${(props) =>
		props.edge === "start"
			? `left: ${FLOATING_BAR_INSET}px;`
			: `right: ${FLOATING_BAR_INSET}px;`}
	${floatingBarStyles}
`;

/**
 * One section of the toolbar (see ToolbarSection).
 *
 * Right alignment is an auto left margin on the first `align: "end"` section
 * rather than `justify-content` on the container, which only knows two groups
 * and breaks as soon as a third section appears.
 */
export const ToolbarGroup = styled.div<{ startsEndGroup?: boolean }>`
	display: flex;
	flex: 0 0 auto;
	flex-direction: row;
	align-items: center;
	gap: 4px;
	${(props) => (props.startsEndGroup ? "margin-left: auto;" : "")}
`;

/**
 * Container for host-provided toolbar UI (a `slot` item's node).
 * Opts the slot out of the gesture system so plain onClick works.
 */
export const ToolbarHostSlot = styled.div`
	display: flex;
	flex-direction: row;
	align-items: center;
	gap: 4px;
`;

/**
 * Vertical divider within the toolbar.
 */
export const ToolbarDivider = styled.div`
	width: 1px;
	height: 20px;
	margin: 0 4px;
	background-color: ${theme.borderSubtle};
	align-self: center;
`;

/**
 * Toolbar icon button (zoom, help and every `command` item).
 */
export const ToolbarIconButton = styled.button`
	display: flex;
	align-items: center;
	justify-content: center;
	width: ${TOOLBAR_BUTTON_SIZE}px;
	height: ${TOOLBAR_BUTTON_SIZE}px;
	padding: 0;
	border: 1px solid transparent;
	border-radius: ${theme.radius};
	background: transparent;
	color: ${theme.iconForeground};
	line-height: 1;
	cursor: pointer;
	transition: background-color ${TOOLBAR_BUTTON_TRANSITION};

	&:hover {
		background-color: ${theme.surfaceHover};
	}

	&:active {
		background-color: ${theme.surfaceActive};
	}

	&:disabled {
		color: ${theme.disabledForeground};
		cursor: default;
	}

	&:disabled:hover,
	&:disabled:active {
		background-color: transparent;
	}

	svg {
		color: ${theme.iconForeground};
	}

	/* Restates the disabled color for the icon: the rule above pins the svg's
	   color, so the one on :disabled never reaches it by inheritance. */
	&:disabled svg,
	&:disabled:hover svg {
		color: ${theme.disabledForeground};
	}
`;

/**
 * The pressed look of a toolbar toggle, laid over an element whose border is
 * already 1px wide.
 */
export const toolbarPressedStyles = css`
	border-color: ${theme.accent};
	background-color: ${theme.surfaceActive};
`;

/**
 * Toolbar toggle button for chrome that stays on screen (either sidebar, or the
 * expanded form through the one switch).
 *
 * Sized like ToolbarIconButton, but takes the pressed look of a category button
 * while what it toggles is shown, so the bar shows what is currently on screen.
 */
export const ToolbarToggleButton = styled.button<{ isOpen: boolean }>`
	display: flex;
	align-items: center;
	justify-content: center;
	width: ${TOOLBAR_BUTTON_SIZE}px;
	height: ${TOOLBAR_BUTTON_SIZE}px;
	padding: 0;
	border: 1px solid transparent;
	border-radius: ${theme.radius};
	background: transparent;
	${(props) => (props.isOpen ? toolbarPressedStyles : "")}
	color: ${theme.iconForeground};
	line-height: 1;
	cursor: pointer;
	transition: all ${TOOLBAR_BUTTON_TRANSITION};

	&:hover {
		background-color: ${theme.surfaceHover};
	}

	svg {
		color: ${theme.iconForeground};
	}
`;

/**
 * Zoom-level readout. Doubles as a button that resets to 100% on click.
 */
export const ZoomReadout = styled.button`
	display: flex;
	align-items: center;
	justify-content: center;
	height: ${TOOLBAR_BUTTON_SIZE}px;
	min-width: 44px;
	padding: 0 4px;
	border: 1px solid transparent;
	border-radius: ${theme.radius};
	background: transparent;
	font-size: 12px;
	font-weight: 500;
	line-height: 1;
	text-align: center;
	color: ${theme.foregroundMuted};
	cursor: pointer;
	user-select: none;
	transition: background-color ${TOOLBAR_BUTTON_TRANSITION};

	&:hover {
		background-color: ${theme.surfaceHover};
	}

	&:active {
		background-color: ${theme.surfaceActive};
	}
`;
