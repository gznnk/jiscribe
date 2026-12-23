import { describe, expect, it } from "vitest";

import {
	parseClipboardParts,
	serializeClipboardParts,
} from "../PartClipboardFormat";

const parts = {
	objectType: "table",
	partKind: "textSlot",
	text: "a\tb\nc\td",
	data: { cells: [["a", "b"]] },
};

const validPayload = { version: 1, ...parts };

describe("parseClipboardParts", () => {
	it("reads back what serializeClipboardParts wrote", () => {
		expect(
			parseClipboardParts(serializeClipboardParts(parts), "a\tb\nc\td"),
		).toEqual(parts);
	});

	it("matches the text/plain across line-ending conversions, keeping the payload's text", () => {
		expect(
			parseClipboardParts(JSON.stringify(validPayload), "a\tb\r\nc\td"),
		).toEqual(parts);
	});

	it("passes a null data", () => {
		expect(
			parseClipboardParts(
				JSON.stringify({ ...validPayload, data: null }),
				"a\tb\nc\td",
			),
		).toEqual({ ...parts, data: null });
	});

	it.each([
		["JSON that does not parse", "{"],
		["another version", { ...validPayload, version: 2 }],
		["an objectType that is not a string", { ...validPayload, objectType: 1 }],
		["a partKind that is not a string", { ...validPayload, partKind: null }],
		["a text that is not a string", { ...validPayload, text: ["a"] }],
		["no data key", { ...parts, data: undefined, version: 1 }],
		["an array", [validPayload]],
		["a text other than the text/plain", { ...validPayload, text: "a\tb" }],
	])("drops a payload with %s", (_label, payload) => {
		const json =
			typeof payload === "string" ? payload : JSON.stringify(payload);
		expect(parseClipboardParts(json, "a\tb\nc\td")).toBeNull();
	});
});
