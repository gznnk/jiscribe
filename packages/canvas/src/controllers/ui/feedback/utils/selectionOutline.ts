/**
 * Stroke width in screen px, shared by every selection outline: the object's own
 * frame (Outline) and the parts addressed inside it (ObjectPartOutline).
 * SelectionOverlay divides it by the zoom, so the outline keeps this width on
 * screen however far the content it wraps is zoomed.
 */
export const SELECTION_OUTLINE_WIDTH = 1.5;
