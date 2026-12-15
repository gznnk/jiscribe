import { type Dispatch, type RefObject, useEffect } from "react";

import { TogglePreviewCommand } from "../commands/view/TogglePreviewCommand";
import type { CanvasAction } from "../reducer/CanvasActions";

/**
 * While the toolbar's toggle holds the canvas in preview, makes Escape leave
 * it (the `togglePreview` command) and do nothing else, from wherever focus is
 * inside the canvas root. An Escape that ends an IME composition is left to
 * the field.
 *
 * Taken in the capture phase on the canvas root, ahead of useKeyboardShortcuts'
 * listener on the same element, and stopped there, the way
 * useCloseOtherShapesPopoverOnEscape keeps the key to itself. Scoped to the
 * root rather than `document`, so with several canvases on a page only the
 * focused one leaves preview.
 *
 * @param rootRef - The focusable canvas root useKeyboardShortcuts listens on;
 *   nothing is attached while it is null (before mount)
 * @param isActive - True only while `previewOwner === "toggle"`, no modal is
 *   open (the modal's own Escape closes it first) and no drag is under way
 *   (`togglePreview` refuses mid-drag, so the key is left to go on to
 *   useKeyboardShortcuts untouched); the listener exists only while true. The host's `viewOnly` preview never sets
 *   it, since only the host can end that one.
 * @param dispatch - Receives the `togglePreview` COMMAND
 * @param isPressHeld - useGestureRecognizer's isPressHeld. While true the
 *   Escape is still taken and stopped but preview is not left, so the press does
 *   not go on to open its drag in edit mode. Read as is, without draining queued
 *   pointer events, so a key within a frame of a pointerdown / pointerup may be
 *   judged against the previous press state
 */
export function useExitPreviewOnEscape(
	rootRef: RefObject<HTMLElement | null>,
	isActive: boolean,
	dispatch: Dispatch<CanvasAction>,
	isPressHeld: () => boolean,
): void {
	useEffect(() => {
		const root = rootRef.current;
		if (!root || !isActive) {
			return;
		}

		const onRootKeyDown = (event: KeyboardEvent) => {
			if (event.key !== "Escape" || event.isComposing) {
				return;
			}
			event.preventDefault();
			// Immediate: with focus on the root itself both listeners sit on the
			// target, where a plain stopPropagation would not keep the other one off.
			event.stopImmediatePropagation();
			if (isPressHeld()) {
				return;
			}
			dispatch({ type: "COMMAND", commandId: TogglePreviewCommand.id });
		};

		root.addEventListener("keydown", onRootKeyDown, true);
		return () => {
			root.removeEventListener("keydown", onRootKeyDown, true);
		};
	}, [rootRef, isActive, dispatch, isPressHeld]);
}
