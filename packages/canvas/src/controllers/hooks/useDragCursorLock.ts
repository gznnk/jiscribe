import { type RefObject, useEffect, useLayoutEffect, useRef } from "react";

import type { DragKind } from "../CanvasTypes";
import { resolveDragCursor } from "./utils/resolveDragCursor";

/**
 * Holds the cursor of what a drag was pressed on over the whole canvas root
 * until the drag ends (resolveDragCursor says which cursor). The pointer capture
 * the recognizer takes does not do it: browsers pick the cursor from the element
 * under the pointer, not from the capture target.
 *
 * The pressed element's cursor is read at every pointerdown, in the capture
 * phase so it is taken before any handler reacts to the press: the pressed
 * element may be hidden or gone by the time the drag opens (controls hide while
 * dragging). The lock is written on the root as {@link DRAG_CURSOR_ATTRIBUTE}
 * (CanvasRoot's style applies it to every descendant) and
 * {@link DRAG_CURSOR_PROPERTY}, outside React's render so a press re-renders
 * nothing.
 *
 * @param rootRef - The canvas root the recognizer's pointer handlers sit on;
 *   nothing is attached while it is null (before mount)
 * @param dragKind - `drag.kind` of the open drag, null when none is open; the
 *   lock is written when it changes
 */
export function useDragCursorLock(
	rootRef: RefObject<HTMLElement | null>,
	dragKind: DragKind | null,
): void {
	const pressedCursorRef = useRef<string | null>(null);

	useEffect(() => {
		const root = rootRef.current;
		if (!root) {
			return;
		}
		const onRootPointerDown = (event: PointerEvent) => {
			pressedCursorRef.current =
				event.target instanceof Element
					? getComputedStyle(event.target).cursor
					: null;
		};
		root.addEventListener("pointerdown", onRootPointerDown, true);
		return () => {
			root.removeEventListener("pointerdown", onRootPointerDown, true);
		};
	}, [rootRef]);

	useLayoutEffect(() => {
		const root = rootRef.current;
		if (!root) {
			return;
		}
		const cursor = resolveDragCursor(dragKind, pressedCursorRef.current);
		if (cursor === null) {
			root.removeAttribute(DRAG_CURSOR_ATTRIBUTE);
			root.style.removeProperty(DRAG_CURSOR_PROPERTY);
			return;
		}
		root.setAttribute(DRAG_CURSOR_ATTRIBUTE, "");
		root.style.setProperty(DRAG_CURSOR_PROPERTY, cursor);
	}, [rootRef, dragKind]);
}

/** Present on the canvas root while a drag holds the cursor. */
export const DRAG_CURSOR_ATTRIBUTE = "data-drag-cursor";

/** The held cursor, read by CanvasRoot's style. */
export const DRAG_CURSOR_PROPERTY = "--jiscribe-drag-cursor";
