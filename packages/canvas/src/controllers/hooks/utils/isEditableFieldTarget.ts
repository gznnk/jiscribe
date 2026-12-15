/**
 * Whether a keystroke on this target belongs to the field it lands in rather
 * than to the canvas: the form elements, and the editable surface a shape's text
 * is edited on — a div, so it is recognized by being editable rather than by
 * its tag (`isContentEditable` is true inside the editable host as well).
 *
 * @param target - A keyboard event's target, the focused element; null and
 *   non-element targets are not fields
 */
export const isEditableFieldTarget = (target: EventTarget | null): boolean =>
	target instanceof HTMLInputElement ||
	target instanceof HTMLTextAreaElement ||
	target instanceof HTMLSelectElement ||
	(target instanceof HTMLElement && target.isContentEditable);
