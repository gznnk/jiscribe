import { describe, expect, it } from "vitest";

import { readLinkRangeAt } from "../readLinkRangeAt";

const URL = "https://example.com/";
const OTHER_URL = "https://example.org/";

describe("readLinkRangeAt", () => {
	const seeTheDocs = [
		{ text: "see " },
		{ text: "the ", link: URL, fontWeight: "bold" },
		{ text: "docs", link: URL },
		{ text: " now" },
	];

	it.each([
		["at its start", 4],
		["inside it", 6],
		["where its bold part ends", 8],
		["at its end", 12],
	])(
		"a caret %s means the whole link, bold part included",
		(_where, offset) => {
			expect(readLinkRangeAt(seeTheDocs, offset)).toEqual({
				start: 4,
				end: 12,
			});
		},
	);

	it.each([0, 3, 13, 16])(
		"a caret with no linked neighbor (%i) means no link",
		(offset) => {
			expect(readLinkRangeAt(seeTheDocs, offset)).toBeNull();
		},
	);

	it("between two links, the one before the caret wins", () => {
		const adjacent = [
			{ text: "ab", link: URL },
			{ text: "cd", link: OTHER_URL },
		];
		expect(readLinkRangeAt(adjacent, 2)).toEqual({ start: 0, end: 2 });
		expect(readLinkRangeAt(adjacent, 3)).toEqual({ start: 2, end: 4 });
		expect(readLinkRangeAt(adjacent, 0)).toEqual({ start: 0, end: 2 });
	});

	it("the same URL linked in two places is two links", () => {
		const apart = [
			{ text: "ab", link: URL },
			{ text: " " },
			{ text: "cd", link: URL },
		];
		expect(readLinkRangeAt(apart, 1)).toEqual({ start: 0, end: 2 });
		expect(readLinkRangeAt(apart, 3)).toEqual({ start: 3, end: 5 });
	});

	it("a body with no run holds none", () => {
		expect(readLinkRangeAt("hello", 2)).toBeNull();
	});
});
