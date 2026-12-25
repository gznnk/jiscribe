import { type RefObject, useEffect, useRef } from "react";

/**
 * Keeps the screen in sight (the tabIndex-ed CanvasRoot of the opened canvas, or
 * of the file's own document) holding focus so the screen-scoped keyboard listener
 * (useKeyboardShortcuts) stays reachable.
 * Shortcuts are scoped to the focused Canvas — this hook is what guarantees
 * "the Canvas the user is working in" actually has focus.
 *
 * The focus is with the screen as long as it is anywhere inside it (readShownScreen),
 * so a control there keeps the focus it took. When this hook moves the focus, it goes
 * to one element of the screen (readFocusTarget).
 *
 * Responsibilities:
 * - Initial focus on mount (opt-out via autoFocus, e.g. multi-Canvas embedding
 *   where the host manages focus).
 * - Focus-ownership tracking via native focusin/focusout on the container
 *   (both bubble, so any focus move inside the canvas updates the flag).
 * - Moving focus to the screen in sight when it is left in another: opening a
 *   canvas makes the screen under it inert, which takes the focus off it only at
 *   the next rendering update, and to body.
 * - Reclaiming focus after it falls to body: when the focused element inside
 *   the canvas is removed from the DOM (a menu control re-rendered by
 *   undo/redo, the text-edit surface closing, etc.), focus falls back to
 *   body. The flag then still says "ours" while activeElement is body, and
 *   nothing else took focus — so it is safe to take it back. The reclaim is
 *   gated on document.hasFocus() so an embedded Canvas (VSCode webview iframe)
 *   does not steal focus back when the user clicks host chrome outside the
 *   frame: focus leaves this document there, but stays within it on unmount.
 *
 * @param containerRef - The element around every screen (CanvasStack, or a page
 *   document's PageFrame); not focusable itself
 * @param readShownScreen - Gives the root element of the screen in sight, asked only
 *   whether the focus is inside it; null while none is mounted. Read at call time,
 *   after each commit
 * @param readFocusTarget - Gives what the focus is put on, whether on mount, back from
 *   body or out of another screen: the screen in sight itself, a focusable element
 *   inside it or what focuses one; null leaves the focus where it is. Read at call
 *   time. Keep the function the same between renders: under `autoFocus`, a new one
 *   takes the focus again
 * @param autoFocus - Take the focus on mount (Canvas prop, default true)
 */
export const useCanvasFocusScope = (
	containerRef: RefObject<HTMLElement | null>,
	readShownScreen: () => HTMLElement | null,
	readFocusTarget: () => Pick<HTMLElement, "focus"> | null,
	autoFocus: boolean,
): void => {
	// Focus-ownership flag. Declared BEFORE the autoFocus effect: mount effects
	// run in declaration order, and the listeners must already be attached when
	// the initial focus() dispatches its focusin.
	const hasFocusWithinRef = useRef(false);
	useEffect(() => {
		const container = containerRef.current;
		if (!container) {
			return;
		}

		const handleFocusIn = () => {
			hasFocusWithinRef.current = true;
		};
		const handleFocusOut = (e: FocusEvent) => {
			// Release ownership ONLY when focus explicitly moved to another element.
			// A null relatedTarget means focus fell to body, which happens both when
			// the focused element is removed from the DOM (Chrome fires focusout with
			// relatedTarget=null on removal; Firefox fires nothing — both end up here
			// with the flag kept) and on a background click outside any focusable.
			// Keeping the flag lets the post-commit effect below reclaim focus; if we
			// cleared it here, the removal path would leave the keyboard scope dead.
			// The intentional-outside-click case is disambiguated by the reclaim's
			// document.hasFocus() gate, not here.
			if (e.relatedTarget !== null) {
				hasFocusWithinRef.current = false;
			}
		};

		container.addEventListener("focusin", handleFocusIn);
		container.addEventListener("focusout", handleFocusOut);
		return () => {
			container.removeEventListener("focusin", handleFocusIn);
			container.removeEventListener("focusout", handleFocusOut);
		};
	}, [containerRef]);

	// Initial focus so shortcuts work before the first click. Gated on
	// document.hasFocus() for the same reason as the reclaim below: an embedded
	// Canvas remounts whenever the host swaps it out and back (VSCode webview
	// replacing it with an error notice on a transient invalid doc, then
	// remounting on the next valid parse). If the user is editing elsewhere at
	// that moment (the text pane, another frame), this document does not have
	// focus, and autoFocus must not yank it into the freshly mounted Canvas.
	useEffect(() => {
		if (autoFocus && document.hasFocus()) {
			readFocusTarget()?.focus();
		}
	}, [autoFocus, readFocusTarget]);

	// Reclaim focus lost to the silent unmount path. Deliberately NO dependency
	// array: an unmount always happens in a React commit, so checking after every
	// render of the owning component is exactly the required timing. Adding []
	// here would break the reclaim (it would only ever run once on mount).
	//
	// document.hasFocus() gates the reclaim to "focus is still inside OUR
	// document". When the Canvas is embedded in an iframe (VSCode webview) and
	// the user clicks host chrome outside the frame, the pointerdown never
	// reaches this document — but focus does leave it, so hasFocus() goes false
	// and we must NOT steal it back. On the silent-unmount path focus only falls
	// to body within this same document, so hasFocus() stays true and the reclaim
	// still fires.
	useEffect(() => {
		if (!hasFocusWithinRef.current || !document.hasFocus()) {
			return;
		}
		const { activeElement } = document;
		const isLeftInAnotherScreen =
			containerRef.current?.contains(activeElement) === true &&
			readShownScreen()?.contains(activeElement) === false;
		if (activeElement === document.body || isLeftInAnotherScreen) {
			readFocusTarget()?.focus();
		}
	});
};
