import { isGestureOptedOut } from "./isGestureOptedOut";

/**
 * Determines whether the target is inside a link a press can open (`a[href]`).
 *
 * A link in the drawing is hit only while it may be opened (ContentGroup gives the
 * others `pointer-events: none`), so no caller asks whether the canvas is in
 * preview. One on the text editing surface is not one of them: the surface is opted
 * out of the gesture system and keeps its links from opening on its own.
 *
 * Told by the element rather than a data-gesture token, since the links of a
 * Markdown body arrive as sanitized HTML that carries none.
 *
 * @param target - The event target
 * @returns true if the target is a link or inside one, and not opted out
 */
export const isLinkTarget = (target: EventTarget | null): boolean => {
	const targetEl = target as Element | null;
	if (!targetEl || typeof targetEl.closest !== "function") {
		return false;
	}
	return targetEl.closest("a[href]") !== null && !isGestureOptedOut(target);
};
