import type { DragKind } from "../../CanvasTypes";

/**
 * The cursor the whole canvas root shows while a drag is open, or null to leave
 * every element its own. A drag keeps the cursor of what was pressed: the handle
 * being dragged need not stay under the pointer (a rotation knob, a resize handle
 * pulled sideways, a connector end over another shape), and without the lock the
 * cursor would follow whatever passes beneath it. `grab` (the rotation knob, a
 * shape library item) turns into `grabbing`, a pan is `grabbing` whatever was
 * pressed, and an unset cursor (the background, a shape's body) holds as
 * `default`.
 *
 * @param dragKind - `drag.kind` of the open drag, null when none is open.
 *   `"inert"` and `"menu"` lock nothing: an inert drag changes nothing, and a
 *   menu control keeps the cursors its own UI shows
 * @param pressedCursor - The computed `cursor` of the element the drag was
 *   pressed on, read at pointerdown; null when no press has been seen, which
 *   locks nothing but a pan
 */
export const resolveDragCursor = (
	dragKind: DragKind | null,
	pressedCursor: string | null,
): string | null => {
	if (dragKind === null || dragKind === "inert" || dragKind === "menu") {
		return null;
	}
	if (dragKind === "pan") {
		return "grabbing";
	}
	if (pressedCursor === null) {
		return null;
	}
	if (pressedCursor === "grab") {
		return "grabbing";
	}
	if (pressedCursor === "" || pressedCursor === "auto") {
		return "default";
	}
	return pressedCursor;
};
