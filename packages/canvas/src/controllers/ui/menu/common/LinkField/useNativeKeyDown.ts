import { useLayoutEffect, useRef } from "react";

/**
 * Hears the keys pressed in an element on the element itself, where stopping one
 * keeps it from the canvas. The canvas root takes its shortcuts in a native listener
 * (useKeyboardShortcuts), which has run by the time React calls an `onKeyDown`; it
 * leaves alone the keys pressed in an input, but not those pressed on a button.
 *
 * @param rootRef - Element listened on; a key pressed on anything inside it is heard
 * @param handleKeyDown - Given the native event, a composing IME's keys included;
 *   may change between renders
 */
export const useNativeKeyDown = (
	rootRef: React.RefObject<HTMLElement | null>,
	handleKeyDown: (event: KeyboardEvent) => void,
): void => {
	// The listener is registered once, so it reads the current render's handler
	// rather than the one the first render closed over.
	const handleKeyDownRef = useRef(handleKeyDown);
	handleKeyDownRef.current = handleKeyDown;

	// With the commit that draws the element, which may focus something in it too.
	useLayoutEffect(() => {
		const root = rootRef.current;
		if (root === null) {
			return;
		}
		const handleRootKeyDown = (event: KeyboardEvent): void => {
			handleKeyDownRef.current(event);
		};
		root.addEventListener("keydown", handleRootKeyDown);
		return () => {
			root.removeEventListener("keydown", handleRootKeyDown);
		};
	}, [rootRef]);
};
