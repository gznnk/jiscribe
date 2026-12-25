import type { TextRunCss } from "./resolveTextRunCss";

/**
 * Writes the inline CSS of one of a run's elements, as React writes it where the run is
 * drawn through a `style` prop.
 *
 * @param element - The element to write to; a property `css` leaves undefined stays as
 *   the element has it
 * @param css - What `resolveTextRunCss` or `TEXT_LINK_CSS` gives. Each property is set
 *   on its own, so a value that is not one of that property's is dropped, whatever CSS
 *   it holds
 */
export const applyTextRunCss = (
	element: HTMLElement,
	css: Partial<Pick<CSSStyleDeclaration, keyof TextRunCss | "font">>,
): void => {
	for (const property of Object.keys(css) as (keyof typeof css)[]) {
		const value = css[property];
		if (value !== undefined) {
			element.style[property] = value;
		}
	}
};
