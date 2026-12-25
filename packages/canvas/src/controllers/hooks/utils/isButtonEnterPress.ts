import { isGestureOptedOut } from "../../gestures/recognizer/targeting/isGestureOptedOut";

/**
 * Whether a keydown is the plain Enter that presses the focused button, on a
 * button that takes its own events (`data-gesture="none"`): a host's in a toolbar
 * slot, a modal's, a notice's. A button driven by gestures is not one of them: it
 * answers the pointer and not the click Enter raises, so Enter there is still the
 * canvas's. Space needs no counterpart here, since panning already leaves it to an
 * opted-out element (usePanKeyHold).
 *
 * @param event - The keydown; held with any modifier it is a shortcut, not a press
 */
export const isButtonEnterPress = (event: KeyboardEvent): boolean =>
	event.key === "Enter" &&
	!event.ctrlKey &&
	!event.metaKey &&
	!event.altKey &&
	!event.shiftKey &&
	event.target instanceof HTMLButtonElement &&
	isGestureOptedOut(event.target);
