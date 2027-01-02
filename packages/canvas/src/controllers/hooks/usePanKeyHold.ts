import { type Dispatch, type RefObject, useEffect, useRef } from "react";
import { flushSync } from "react-dom";

import type { CanvasGestureHandling } from "../CanvasGestureHandling";
import { isGestureOptedOut } from "../gestures/recognizer/targeting/isGestureOptedOut";
import type { CanvasAction } from "../reducer/CanvasActions";
import { isEditableFieldTarget } from "./utils/isEditableFieldTarget";

/**
 * Follows Space being held for a pan into `isPanKeyHeld` (SET_PAN_KEY_HELD),
 * which makes a mouse or pen primary-button drag pan wherever it starts
 * (isPanKeyPan).
 *
 * Space is taken on the canvas root's keydown, and its default (scrolling the
 * page, typing a space, pressing a focused button) prevented, unless a modifier
 * is held, an IME is composing, focus is in a field the keystroke belongs to
 * (isEditableFieldTarget) or in an element opted out of gestures
 * (isGestureOptedOut), or the page keeps Space under `"cooperative"`. A menu's
 * gesture-driven button keeps no Space of its own, so focus left on one by a
 * click does not stop it. Whether a drag or a modal refuses it is the reducer's
 * to decide. Key repeats are prevented but not dispatched again.
 *
 * A command bound to Space outranks the pan: this listens on the same element
 * as useKeyboardShortcuts and leaves a keydown it prevented alone, which holds
 * only while this hook is called after that one, so its listener is attached
 * later and runs second.
 *
 * Released on Space's keyup, on the window losing focus, and on focus moving
 * to an element outside the root — the keyup is then delivered elsewhere or
 * not at all. The keyup is heard on `window` so it still arrives once focus has
 * moved inside the page. A focusout with no element to go to (the focused
 * element unmounted, see useCanvasFocusScope) releases nothing.
 *
 * @param rootRef - The focusable canvas root useKeyboardShortcuts listens on;
 *   nothing is attached while it is null (before mount)
 * @param gestureHandling - The canvas's `gestureHandling` prop; under
 *   `"cooperative"` Space is never taken
 * @param dispatch - Receives SET_PAN_KEY_HELD
 * @param processPendingGestures - useGestureRecognizer's; run, committed,
 *   before Space is raised, so a Space pressed in the frame that ended a drag
 *   is not refused as if the drag were still open
 */
export function usePanKeyHold(
	rootRef: RefObject<HTMLElement | null>,
	gestureHandling: CanvasGestureHandling,
	dispatch: Dispatch<CanvasAction>,
	processPendingGestures: () => void,
): void {
	// Whether a raise has been dispatched since the last release, so a Space
	// typed anywhere else on the page dispatches nothing. Not the state's own
	// flag: a press and release can both land before the render that raises it.
	const isRaisedRef = useRef(false);

	useEffect(() => {
		const root = rootRef.current;
		if (!root || gestureHandling === "cooperative") {
			return;
		}

		const onRootKeyDown = (event: KeyboardEvent) => {
			if (
				event.code !== "Space" ||
				event.defaultPrevented ||
				event.isComposing ||
				event.ctrlKey ||
				event.metaKey ||
				event.altKey ||
				event.shiftKey ||
				isEditableFieldTarget(event.target) ||
				isGestureOptedOut(event.target)
			) {
				return;
			}
			event.preventDefault();
			if (event.repeat) {
				return;
			}
			flushSync(() => {
				processPendingGestures();
			});
			isRaisedRef.current = true;
			dispatch({ type: "SET_PAN_KEY_HELD", isHeld: true });
		};

		root.addEventListener("keydown", onRootKeyDown);
		return () => {
			root.removeEventListener("keydown", onRootKeyDown);
		};
	}, [rootRef, gestureHandling, dispatch, processPendingGestures]);

	useEffect(() => {
		const root = rootRef.current;
		if (!root) {
			return;
		}

		const release = () => {
			if (!isRaisedRef.current) {
				return;
			}
			isRaisedRef.current = false;
			dispatch({ type: "SET_PAN_KEY_HELD", isHeld: false });
		};
		const onWindowKeyUp = (event: KeyboardEvent) => {
			if (event.code === "Space") {
				release();
			}
		};
		const onRootFocusOut = (event: FocusEvent) => {
			if (
				event.relatedTarget instanceof Node &&
				!root.contains(event.relatedTarget)
			) {
				release();
			}
		};

		window.addEventListener("keyup", onWindowKeyUp);
		window.addEventListener("blur", release);
		root.addEventListener("focusout", onRootFocusOut);
		return () => {
			window.removeEventListener("keyup", onWindowKeyUp);
			window.removeEventListener("blur", release);
			root.removeEventListener("focusout", onRootFocusOut);
		};
	}, [rootRef, dispatch]);
}
