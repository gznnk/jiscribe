import { type KeyboardEvent, type RefObject, useCallback, useRef } from "react";

/**
 * Keeps a key held down on a control from going on in the text, where the control may hand
 * the focus: Enter held on the undo button would break the paragraph the caret is in, once
 * the last step is undone.
 *
 * @param textRef - The element around the text
 * @returns The capturing `keydown` handler for the element around the page; stable
 */
export const useHeldKeyGuard = (
	textRef: RefObject<HTMLElement | null>,
): ((event: KeyboardEvent) => void) => {
	const isPressedOnControlRef = useRef(false);
	return useCallback(
		(event) => {
			const isInText = textRef.current?.contains(event.target as Node) === true;
			if (!event.repeat) {
				isPressedOnControlRef.current = !isInText;
			} else if (isInText && isPressedOnControlRef.current) {
				event.preventDefault();
				event.stopPropagation();
			}
		},
		[textRef],
	);
};
