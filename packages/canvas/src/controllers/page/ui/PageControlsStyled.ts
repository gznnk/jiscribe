import styled from "@emotion/styled";

import { scrollbarStyles } from "../../../foundation/theme/themeScrollbarStyles";
import { theme } from "../../../foundation/theme/themeTokens";
import {
	TOOLBAR_BUTTON_SIZE,
	TOOLBAR_PILL_BOTTOM,
} from "../../ui/menu/floatingBarLayout";
import { ObjectMenuContainer } from "../../ui/menu/ObjectMenu/ObjectMenuStyled";
import { ToolbarIconButton } from "../../ui/menu/Toolbar/ToolbarStyled";

/** The button of the picker: the name of a kind and a chevron. */
export const KindPickerButton = styled(ToolbarIconButton)`
	justify-content: space-between;
	gap: 4px;
	width: auto;
	/* Wide enough for most names, so that the pill does not jump with the caret. */
	min-width: 116px;
	height: ${TOOLBAR_BUTTON_SIZE}px;
	padding: 0 6px 0 10px;
	font-size: 13px;
	white-space: nowrap;
	color: ${theme.foreground};
`;

/** From the bottom of the pill to where its panel starts, and from there to the end of the frame, at least. */
const KIND_LIST_MARGIN = 16;

/** As high as fits under the pill in the frame (PageFrame), and scrolled where that is too little. */
export const KindList = styled.div`
	box-sizing: border-box;
	display: flex;
	flex-direction: column;
	gap: 2px;
	max-height: calc(100cqh - ${TOOLBAR_PILL_BOTTOM + KIND_LIST_MARGIN}px);
	padding: 6px;
	overflow-y: auto;
	${scrollbarStyles}
`;

export const KindOption = styled.button<{ isCurrent: boolean }>`
	flex: none;
	min-width: 148px;
	padding: 6px 10px;
	border: 1px solid
		${({ isCurrent }) => (isCurrent ? theme.accent : "transparent")};
	border-radius: ${theme.radius};
	background: ${({ isCurrent }) =>
		isCurrent ? theme.surfaceActive : "transparent"};
	color: ${theme.foreground};
	font-size: 14px;
	line-height: 1.4;
	text-align: left;
	white-space: nowrap;
	cursor: pointer;

	&:hover {
		background-color: ${theme.surfaceHover};
	}
`;

/** The menu over the selected text, in the scrolled content; the text menu writes `left` and `top`. */
export const TextMenuContainer = styled(ObjectMenuContainer)`
	position: absolute;
	left: 0;
	top: 0;
	gap: 2px;
	white-space: normal;

	& button {
		font-family: inherit;
	}
`;

export const TextColorPanel = styled.div`
	display: flex;
	align-items: center;
	gap: 6px;
	padding: 12px;
`;

/** What the focus goes to while the help is open: around it, and nothing to see. */
export const HelpFocusTarget = styled.div`
	outline: none;
`;
