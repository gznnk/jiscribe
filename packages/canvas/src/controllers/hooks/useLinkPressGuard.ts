import { type RefObject, useEffect } from "react";

import { isLinkTarget } from "../gestures/recognizer/targeting/isLinkTarget";

/**
 * Leaves a press on a link in the drawing to the browser, which opens the link on a
 * click, but for the parts that would get in the canvas's way:
 *
 * - The click a drag ends in opens nothing. The recognizer's pointer capture alone
 *   does not see to it: a drag over before its frame is never captured, and a browser
 *   has a slop of its own within which a touch is still a tap.
 * - The link is not carried off as a native drag, which would cancel the pointer.
 * - The focus stays with the canvas. On the link, Enter would open it again, after
 *   leaving preview too. A focus the keyboard moved there is left alone.
 *
 * @param rootRef - The focusable canvas root the recognizer's pointer handlers sit
 *   on; nothing is attached while it is null (before mount)
 * @param processPendingGestures - Has the recognizer take the events still queued,
 *   the release a click follows among them
 * @param isLatestPressDrag - Whether the latest press the recognizer took became a
 *   drag, asked after processPendingGestures
 */
export function useLinkPressGuard(
	rootRef: RefObject<HTMLElement | null>,
	processPendingGestures: () => void,
	isLatestPressDrag: () => boolean,
): void {
	useEffect(() => {
		const root = rootRef.current;
		if (!root) {
			return;
		}

		const cancelClickAfterDrag = (event: MouseEvent) => {
			// detail 0: Enter on a focused link, a click no press led to.
			if (event.detail === 0 || !isLinkTarget(event.target)) {
				return;
			}
			processPendingGestures();
			if (isLatestPressDrag()) {
				event.preventDefault();
				// A host may open links itself, under any click its document hears
				// (a VSCode webview does).
				event.stopPropagation();
			}
		};
		const cancelNativeLinkDrag = (event: DragEvent) => {
			if (isLinkTarget(event.target)) {
				event.preventDefault();
			}
		};
		const returnFocusFromPressedLink = (event: FocusEvent) => {
			if (
				isLinkTarget(event.target) &&
				!(event.target as Element).matches(":focus-visible")
			) {
				root.focus({ preventScroll: true });
			}
		};

		root.addEventListener("click", cancelClickAfterDrag, true);
		// The middle button's click.
		root.addEventListener("auxclick", cancelClickAfterDrag, true);
		root.addEventListener("dragstart", cancelNativeLinkDrag);
		root.addEventListener("focusin", returnFocusFromPressedLink);
		return () => {
			root.removeEventListener("click", cancelClickAfterDrag, true);
			root.removeEventListener("auxclick", cancelClickAfterDrag, true);
			root.removeEventListener("dragstart", cancelNativeLinkDrag);
			root.removeEventListener("focusin", returnFocusFromPressedLink);
		};
	}, [rootRef, processPendingGestures, isLatestPressDrag]);
}
