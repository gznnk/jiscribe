import { css, keyframes } from "@emotion/react";
import styled from "@emotion/styled";

import { scrollbarStyles } from "../../../../foundation/theme/themeScrollbarStyles";
import { theme } from "../../../../foundation/theme/themeTokens";

/** Gap in px between the bottom of the canvas area and the stack. */
const STACK_BOTTOM_INSET = 24;

/** Width in px of a notice where the canvas area has room for it. */
const NOTICE_WIDTH = 480;

/** Room in px kept free on both sides of a notice together, in a narrow canvas area. */
const NOTICE_SIDE_ROOM = 32;

/** Height in px of a notice's first row: a line of its text, which the icon is centred on. */
const NOTICE_LINE_HEIGHT = 20;

/** Size in px of the × and the height of the "Show details" button. */
const NOTICE_BUTTON_SIZE = 24;

/** Height in px past which the opened details scroll. */
const DETAILS_MAX_HEIGHT = 160;

const ENTER_DURATION_MS = 120;

/**
 * One animation for the whole life of a `"timed"` notice: in, hold, out. The
 * percentages are against the duration NoticeStack passes, so at 2 s the first 6%
 * and the last 8% are roughly 120ms and 160ms.
 */
const timedNoticeCycle = keyframes`
	from {
		opacity: 0;
		transform: translateY(8px);
	}
	6% {
		opacity: 1;
		transform: translateY(0);
	}
	92% {
		opacity: 1;
		transform: translateY(0);
	}
	to {
		opacity: 0;
		transform: translateY(4px);
	}
`;

/** The way in of a notice that stays; it is taken down with no way out. */
const stayingNoticeEnter = keyframes`
	from {
		opacity: 0;
		transform: translateY(8px);
	}
`;

/**
 * The stack, over the bottom centre of the canvas area and growing upward. Nothing
 * in it takes the pointer but the buttons and the opened details, so a shape under
 * a notice can still be pressed.
 */
export const NoticeStackRoot = styled.div`
	position: absolute;
	left: 0;
	right: 0;
	bottom: ${STACK_BOTTOM_INSET}px;
	display: flex;
	flex-direction: column;
	align-items: center;
	gap: 8px;
	pointer-events: none;
`;

/** The look a notice and the mark of the minimized ones share. */
const noticeSurfaceStyles = css`
	box-sizing: border-box;
	border: 1px solid ${theme.border};
	border-radius: ${theme.radius};
	background: ${theme.surface};
	box-shadow: ${theme.shadow};
`;

type NoticeBoxProps = {
	/** Everything but an `"info"` notice; colors the text and the icon. */
	isWarning: boolean;
	/** Whether the notice goes away on its own; its duration comes through `style`. */
	isTimed: boolean;
};

export const NoticeBox = styled.div<NoticeBoxProps>`
	${noticeSurfaceStyles}
	flex: none;
	width: min(${NOTICE_WIDTH}px, 100% - ${NOTICE_SIDE_ROOM}px);
	padding: 8px 16px;
	color: ${(props) => (props.isWarning ? theme.errorFg : theme.foreground)};
	font-size: 13px;
	line-height: ${NOTICE_LINE_HEIGHT}px;
	animation: ${(props) =>
		props.isTimed ? timedNoticeCycle : stayingNoticeEnter}
		${ENTER_DURATION_MS}ms ease-out both;

	@media (prefers-reduced-motion: reduce) {
		animation-name: none;
	}
`;

/** The icon, the message and the buttons, each held to the first line. */
export const NoticeRow = styled.div`
	display: flex;
	align-items: flex-start;
	gap: 8px;
`;

export const NoticeIcon = styled.span`
	flex: none;
	display: flex;
	align-items: center;
	height: ${NOTICE_LINE_HEIGHT}px;
`;

export const NoticeMessage = styled.div`
	flex: 1;
	min-width: 0;
	white-space: pre-wrap;
	overflow-wrap: anywhere;
`;

const noticeButtonStyles = css`
	flex: none;
	display: flex;
	align-items: center;
	justify-content: center;
	box-sizing: border-box;
	height: ${NOTICE_BUTTON_SIZE}px;
	/* Taller than a line of the message, without making the row taller for it. */
	margin-block: ${(NOTICE_LINE_HEIGHT - NOTICE_BUTTON_SIZE) / 2}px;
	border: none;
	border-radius: ${theme.radius};
	background: transparent;
	cursor: pointer;
	pointer-events: auto;

	&:hover {
		background-color: ${theme.surfaceHover};
	}
`;

/** Opens and closes the details, saying which in its text. */
export const NoticeDetailsToggle = styled.button`
	${noticeButtonStyles}
	padding: 0 8px;
	color: ${theme.foreground};
	font-size: 12px;
	white-space: nowrap;
`;

/** The ×. Pulled into the box's padding, so its cross sits near the edge. */
export const NoticeCloseButton = styled.button`
	${noticeButtonStyles}
	width: ${NOTICE_BUTTON_SIZE}px;
	margin-right: -8px;
	padding: 0;
	color: ${theme.iconForeground};
`;

/**
 * The opened details. Text can be selected in it, against the rest of the canvas,
 * so a path in it can be copied.
 */
export const NoticeDetails = styled.div`
	box-sizing: border-box;
	max-height: ${DETAILS_MAX_HEIGHT}px;
	margin-top: 8px;
	padding: 6px 8px;
	overflow: auto;
	border: 1px solid ${theme.borderSubtle};
	border-radius: ${theme.radius};
	background: ${theme.inputBg};
	color: ${theme.foreground};
	font-size: 12px;
	line-height: 18px;
	white-space: pre-wrap;
	overflow-wrap: anywhere;
	cursor: text;
	pointer-events: auto;
	user-select: text;
	-webkit-user-select: text;
	${scrollbarStyles}
`;

/** The line under the details that were cut short. */
export const NoticeMoreDetails = styled.div`
	color: ${theme.foregroundMuted};
`;

/** The mark standing for every minimized notice. */
export const MinimizedNoticesButton = styled.button`
	${noticeSurfaceStyles}
	flex: none;
	display: flex;
	align-items: center;
	justify-content: center;
	width: 32px;
	height: 32px;
	padding: 0;
	color: ${theme.errorFg};
	cursor: pointer;
	pointer-events: auto;

	/* Over the surface, not in place of it: the hover color is translucent. */
	&:hover {
		background-image: linear-gradient(
			${theme.surfaceHover},
			${theme.surfaceHover}
		);
	}
`;
