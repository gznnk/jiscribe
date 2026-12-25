/**
 * Keeps the press that is under way from what comes on screen under it, for what closes
 * at a `pointerdown`: the `mousedown` of the same press would move the focus and the
 * caret there. Harmless when no press is under way.
 */
export const ignoreRestOfPress = (): void => {
	const stop = (): void => {
		window.removeEventListener("mousedown", ignore, true);
		window.removeEventListener("pointerdown", stop, true);
	};
	const ignore = (event: MouseEvent): void => {
		event.preventDefault();
		event.stopPropagation();
		stop();
	};
	window.addEventListener("mousedown", ignore, true);
	window.addEventListener("pointerdown", stop, true);
};
