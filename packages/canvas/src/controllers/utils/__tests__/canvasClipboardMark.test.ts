import { describe, expect, it } from "vitest";

import {
	CANVAS_CLIPBOARD_TYPE,
	isCanvasClipboardText,
} from "../canvasClipboardMark";

describe("isCanvasClipboardText", () => {
	it.each([
		[JSON.stringify({ __type: CANVAS_CLIPBOARD_TYPE, objects: 3 }), true],
		[JSON.stringify({ note: CANVAS_CLIPBOARD_TYPE }), false],
		[JSON.stringify([CANVAS_CLIPBOARD_TYPE]), false],
		[`{ "__type": "${CANVAS_CLIPBOARD_TYPE}"`, false],
		["null", false],
	])("%s is %s", (text, expected) => {
		expect(isCanvasClipboardText(text)).toBe(expected);
	});
});
