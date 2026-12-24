import { describe, expect, it } from "vitest";

import { isCanvasImageName } from "../canvasImageName";

describe("isCanvasImageName", () => {
	it.each([
		["fig.jis.png", true],
		["fig.jis.svg", true],
		["/abs/dir/FIG.JIS.SVG", true],
		[".jis.png", true],
		["fig.png", false],
		["fig.svg", false],
		["fig.jis.json", false],
		["fig.jis.json.png", false],
		["fig.jiscribe.png", false],
		["fig.jis.png.bak", false],
		["dir.jis.png/fig.png", false],
		["figjis.png", false],
	])("%s -> %s", (path, expected) => {
		expect(isCanvasImageName(path)).toBe(expected);
	});
});
