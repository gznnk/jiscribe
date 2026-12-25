import { describe, expect, it } from "vitest";

import { createKnownContent } from "../knownContent";

const doc = { version: 1, root: [{ id: "a", x: 1 }] };
const docText = JSON.stringify(doc, null, 2);

/** The record of a file that said `text` last. */
const knowing = (text: string) => {
	const known = createKnownContent();
	known.note(text);
	return known;
};

describe("knownContent", () => {
	it.each([
		["a final newline", `${docText}\n`],
		["another indentation", JSON.stringify(doc)],
		["another line ending", docText.replaceAll("\n", "\r\n")],
		["the very same text", docText],
	])("takes %s for the same content", (_change, text) => {
		expect(knowing(docText).isSame(text)).toBe(true);
	});

	it("tells another value", () => {
		expect(knowing(docText).isSame(docText.replace("1,", "2,"))).toBe(false);
	});

	it("takes a text that is no JSON for new, on either side", () => {
		expect(knowing(docText).isSame("{ broken")).toBe(false);
		expect(knowing("{ broken").isSame(docText)).toBe(false);
		expect(knowing("{ broken").isSame("{ broken")).toBe(false);
	});

	it("knows nothing at first", () => {
		expect(createKnownContent().isSame(docText)).toBe(false);
	});

	it("compares with what was noted last", () => {
		const known = knowing(docText);
		expect(known.isSame(`${docText}\n`)).toBe(true);
		known.note('{"root":[]}');
		expect(known.isSame(docText)).toBe(false);
		expect(known.isSame('{ "root": [] }')).toBe(true);
	});
});
