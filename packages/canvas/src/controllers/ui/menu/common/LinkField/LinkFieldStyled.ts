import styled from "@emotion/styled";

import { theme } from "../../../../../foundation/theme/themeTokens";
import {
	PropertyIconButton,
	PropertyTextFieldRoot,
} from "../../PropertyPanel/common/PropertyControlsStyled";

/** The field, and under it the reason it refused what was typed. */
export const LinkFieldRoot = styled.div`
	flex: 1;
	min-width: 0;
	display: flex;
	flex-direction: column;
	gap: 4px;
`;

/** The input and its buttons, side by side. */
export const LinkFieldControls = styled.div`
	display: flex;
	align-items: center;
	gap: 4px;
`;

/** The box of the input, outlined in the error color while what it holds is refused. */
export const LinkFieldInputBox = styled(PropertyTextFieldRoot)<{
	isRefused: boolean;
}>`
	&,
	&:hover,
	&:focus-within {
		${({ isRefused }) => isRefused && `border-color: ${theme.errorFg};`}
	}

	&:focus-within {
		${({ isRefused }) => isRefused && `box-shadow: 0 0 0 1px ${theme.errorFg};`}
	}
`;

/** A link drawn as the button beside it. */
export const LinkFieldOpenAnchor = PropertyIconButton.withComponent("a");

/** Why the typed text was refused. */
export const LinkFieldRefusal = styled.div`
	font-size: 11px;
	line-height: 1.4;
	color: ${theme.errorFg};
`;
