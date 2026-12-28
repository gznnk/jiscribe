import { describe, expect, it } from "vitest";

import { mayCarryImageFiles } from "../mayCarryImageFiles";

const dragOf = (
	types: string[],
	items: { kind: string; type: string }[],
): DataTransfer => ({ types, items }) as unknown as DataTransfer;

const fileDragOf = (...fileTypes: string[]): DataTransfer =>
	dragOf(
		["Files"],
		fileTypes.map((type) => ({ kind: "file", type })),
	);

describe("mayCarryImageFiles", () => {
	it.each([
		["an image", fileDragOf("image/png")],
		["an image among other files", fileDragOf("application/pdf", "image/png")],
		["a file of undisclosed type", fileDragOf("")],
		["a file as Firefox shows it", fileDragOf("application/x-moz-file")],
		["files a browser lists no items for", dragOf(["Files"], [])],
	])("lets through %s", (_name, dataTransfer) => {
		expect(mayCarryImageFiles(dataTransfer)).toBe(true);
	});

	it.each([
		["no data at all", null],
		["files known to be something else", fileDragOf("application/pdf")],
		[
			"selected text",
			dragOf(["text/plain"], [{ kind: "string", type: "text/plain" }]),
		],
	])("rules out %s", (_name, dataTransfer) => {
		expect(mayCarryImageFiles(dataTransfer)).toBe(false);
	});
});
