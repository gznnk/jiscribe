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

/**
 * The links of the drawing a press may open: an absolute `http:` / `https:` URL or a
 * `mailto:` one, the scheme in either case. They are the schemes a run's `link` may
 * have (isTextLinkUrl). A Markdown body's links are held to no such rule, and the
 * rest of them (a relative path, `#heading`, `tel:`, `ftp:`) take no press: a
 * relative one would open an address of the page the canvas is on. The slashes are
 * part of the prefix because `https:settings` is relative too, on an https page. The
 * desktop app lets out links of these schemes alone (`viewerWindows.ts`), so one added
 * here has to be added there.
 */
export const PRESSABLE_LINK_SELECTOR =
	'a[href^="http://" i], a[href^="https://" i], a[href^="mailto:" i]';

type ContentGroupProps = {
	isContentPointerInert: boolean;
	isLinkPressable: boolean;
	isContentHidden: boolean;
};

/**
 * SVG group element. While the content is pointer-inert (draw mode, preview) it
 * forcibly disables pointer-events on descendants, so every press lands on the
 * viewport. !important is required because each shape explicitly sets
 * pointer-events: auto/all.
 *
 * A link drawn in a text (a run's, a Markdown body's) takes no press either: the
 * press lands on the shape or the connector label the text belongs to, which it
 * picks, drags or opens for editing. The exception is `isLinkPressable` (preview),
 * which lets a press reach the links of PRESSABLE_LINK_SELECTOR, those a nested canvas
 * draws among them, the content around them staying inert. The shape or connector
 * around such a link gives up its claim on touches then (CanvasRoot's `touch-action`),
 * which would keep a drag from the link from scrolling the page a cooperative canvas
 * is embedded in.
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
	${({ isLinkPressable }) =>
		isLinkPressable &&
		`
		& :is(${PRESSABLE_LINK_SELECTOR}) {
			pointer-events: auto !important;
		}
		& [data-kind] {
			touch-action: auto !important;
		}
	`}
`;
