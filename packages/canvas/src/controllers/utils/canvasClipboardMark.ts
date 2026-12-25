import { isObject } from "@jiscribe/basic-validators";

/** What the text a canvas copies shapes as (ClipboardData) names itself by, in its `__type`. */
export const CANVAS_CLIPBOARD_TYPE = "jiscribe-canvas-clipboard";

/**
 * Whether a clipboard's text is shapes copied on a canvas, by the name in it alone: what
 * is in the rest is not looked at, nor whether a canvas would take it (isClipboardData).
 */
export const isCanvasClipboardText = (text: string): boolean => {
	if (!text.includes(CANVAS_CLIPBOARD_TYPE)) {
		return false;
	}
	try {
		const value: unknown = JSON.parse(text);
		return (
			isObject(value) &&
			(value as Record<string, unknown>).__type === CANVAS_CLIPBOARD_TYPE
		);
	} catch {
		return false;
	}
};
