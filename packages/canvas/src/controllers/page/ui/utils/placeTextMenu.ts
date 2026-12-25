import { calcTextMenuPosition } from "./calcTextMenuPosition";
import type { SelectedLines } from "../../editor/measureSelectedLines";
import { PAGE_CONTROL_ATTRIBUTE } from "../../pageDomAttributes";

/**
 * Puts the menu over the selected text where it belongs (calcTextMenuPosition); nothing
 * while there is no menu.
 *
 * @param frame - The element around the page, which holds the pills
 * @param scroller - What the page scrolls in, and what the menu is positioned against
 * @param lines - In client px
 */
export const placeTextMenu = (
	frame: HTMLElement,
	scroller: HTMLElement,
	lines: SelectedLines,
): void => {
	const menu = scroller.querySelector<HTMLElement>(
		`[${PAGE_CONTROL_ATTRIBUTE}="textMenu"]`,
	);
	if (menu === null) {
		return;
	}
	const { left, top } = scroller.getBoundingClientRect();
	const { x, y } = calcTextMenuPosition({
		lines,
		frame: {
			left,
			top,
			right: left + scroller.clientWidth,
			bottom: top + scroller.clientHeight,
		},
		menuSize: { width: menu.offsetWidth, height: menu.offsetHeight },
		obstacles: Array.from(
			frame.querySelectorAll(`[${PAGE_CONTROL_ATTRIBUTE}="pill"]`),
			(pill) => pill.getBoundingClientRect(),
		),
	});
	menu.style.left = `${x - left}px`;
	menu.style.top = `${y - top + scroller.scrollTop}px`;
};
