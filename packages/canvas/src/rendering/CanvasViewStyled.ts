import styled from "@emotion/styled";

import { theme } from "../foundation/theme/themeTokens";

/**
 * Styled SVG element for rendering the diagram.
 */
export const Svg = styled.svg`
	display: block;
	box-sizing: border-box;
	background-color: ${theme.canvasBg};
	outline: none;
	/* Hosts may set font-synthesis: none (Vite template default), which makes
	   fontStyle: italic a no-op for fonts without an italic face — every major
	   Japanese font. Re-allow synthesis for canvas content so the italic and
	   bold toggles always render, on any host. */
	font-synthesis: weight style;
	* {
		outline: none;
	}
`;

type ContentGroupProps = {
	isContentPointerInert: boolean;
	isContentHidden: boolean;
};

/**
 * SVG group element. While the content is pointer-inert (draw mode, preview) it
 * forcibly disables pointer-events on descendants, so every press lands on the
 * viewport. !important is required because each shape explicitly sets
 * pointer-events: auto/all.
 *
 * A link drawn in a text (a run's, a Markdown body's) takes no press at any time:
 * the press lands on the shape or the connector label the text belongs to, which
 * it picks, drags or opens for editing.
 *
 * auto (theme-following) colors are resolved to role-specific theme tokens by
 * `resolveAutoColor` and applied via CSS, so there is no need here to pin `currentColor`
 * to the foreground (issue #38 / doc 08).
 *
 * `visibility` rather than `display` for the font gate: a hidden group is still
 * laid out, which is what keeps the browser fetching the faces its text needs
 * (and leaves the ground — the SVG's own background and the grid — painted).
 */
export const ContentGroup = styled.g<ContentGroupProps>`
	${({ isContentHidden }) => isContentHidden && `visibility: hidden;`}
	a[href] {
		pointer-events: none !important;
	}
	${({ isContentPointerInert }) =>
		isContentPointerInert &&
		`
		* {
			pointer-events: none !important;
		}
	`}
`;
