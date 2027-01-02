import { describe, expect, it } from "vitest";

import { hasCanvasFileExtension } from "../canvasStore";

describe("hasCanvasFileExtension", () => {
	it.each([
		["fig.jis", true],
		["fig.jis.json", true],
		["fig.jiscribe", true],
		["fig.jiscribe.json", true],
		["/abs/dir/Notes.JIS", true],
		[".jis", false],
		[".jis.json", false],
		["fig.jis.png", false],
		["fig.json", false],
		["fig.jis.bak", false],
		["dir.jis/fig.txt", false],
	])("%s -> %s", (path, expected) => {
		expect(hasCanvasFileExtension(path)).toBe(expected);
	});
});
