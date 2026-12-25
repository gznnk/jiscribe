/**
 * Keeps a press on a link in a text being edited from opening it. The browser opens
 * none inside an editable element, but a host may on its own (a VSCode webview
 * opens the link under any click its document hears), so the click does not leave
 * the surface.
 */
export const suppressLinkClick = (event: MouseEvent): void => {
	if (event.target instanceof Element && event.target.closest("a") !== null) {
		event.preventDefault();
		event.stopPropagation();
	}
};
