import { type RefObject, useEffect, useState } from "react";

/** `drop` beside `dragend`, which does not come where the text dragged is gone from the page. */
const RELEASE_EVENTS = ["pointerup", "drop", "dragend"] as const;

/**
 * Tells whether the menu over the selected text is one to show: while the text has the
 * focus, or the menu itself, and nothing is being selected or dragged by a pointer pressed in the text.
 *
 * @param scrollerRef - The element around the text and the menu
 * @param textRef - The element around the text alone
 */
export const useIsTextInUse = (
	scrollerRef: RefObject<HTMLElement | null>,
	textRef: RefObject<HTMLElement | null>,
): boolean => {
	const [hasFocus, setHasFocus] = useState(false);
	const [isPressed, setIsPressed] = useState(false);

	useEffect(() => {
		const scroller = scrollerRef.current;
		if (scroller === null) {
			return;
		}
		const handleFocusIn = (): void => {
			setHasFocus(true);
		};
		const handleFocusOut = ({ target, relatedTarget }: FocusEvent): void => {
			// The window alone loses the focus where the element is still the active one.
			const nextHolder =
				relatedTarget ??
				(document.activeElement === target ? document.activeElement : null);
			setHasFocus(scroller.contains(nextHolder as Node | null));
		};
		setHasFocus(scroller.contains(document.activeElement));
		scroller.addEventListener("focusin", handleFocusIn);
		scroller.addEventListener("focusout", handleFocusOut);
		return () => {
			scroller.removeEventListener("focusin", handleFocusIn);
			scroller.removeEventListener("focusout", handleFocusOut);
		};
	}, [scrollerRef]);

	useEffect(() => {
		const text = textRef.current;
		if (text === null) {
			return;
		}
		let isDragging = false;
		const handlePress = ({ button }: PointerEvent): void => {
			// The release of another button may go to the browser's own menu.
			if (button === 0) {
				setIsPressed(true);
			}
		};
		const handleRelease = (): void => {
			isDragging = false;
			setIsPressed(false);
		};
		const handleDragStart = (): void => {
			isDragging = true;
		};
		const handleCancel = (): void => {
			// The browser takes the pointer over for a drag, which goes on.
			if (!isDragging) {
				handleRelease();
			}
		};
		text.addEventListener("pointerdown", handlePress);
		text.addEventListener("dragstart", handleDragStart);
		window.addEventListener("pointercancel", handleCancel, true);
		RELEASE_EVENTS.forEach((type) => {
			window.addEventListener(type, handleRelease, true);
		});
		return () => {
			text.removeEventListener("pointerdown", handlePress);
			text.removeEventListener("dragstart", handleDragStart);
			window.removeEventListener("pointercancel", handleCancel, true);
			RELEASE_EVENTS.forEach((type) => {
				window.removeEventListener(type, handleRelease, true);
			});
		};
	}, [textRef]);

	return hasFocus && !isPressed;
};
