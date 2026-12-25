import { describe, expect, it } from "vitest";

import { createParagraph } from "../../__tests__/support/createPageDoc";
import { mergePageBlocks } from "../mergePageBlocks";
import { readCachedBlockNode } from "../readCachedBlockNode";

/** Blocks from words: `a` is a paragraph of that id and text, `a:x` one of the id saying x. */
const blocksOf = (words: string) =>
	words
		.split(" ")
		.filter((word) => word !== "")
		.map((word) => {
			const [id, text = id] = word.split(":");
			return readCachedBlockNode(createParagraph(id, { text }));
		});

const merge = (base: string, mine: string, theirs: string) => {
	const { blocks, isMineKept } = mergePageBlocks({
		base: blocksOf(base),
		mine: blocksOf(mine),
		theirs: blocksOf(theirs),
	});
	return {
		isMineKept,
		words: blocks
			.map(({ attrs, textContent }) =>
				attrs.id === textContent ? attrs.id : `${attrs.id}:${textContent}`,
			)
			.join(" "),
	};
};

describe("mergePageBlocks", () => {
	it.each([
		[
			"another paragraph edited",
			"a b c",
			"a b:me c",
			"a b c:they",
			"a b:me c:they",
		],
		[
			"blocks put in around it",
			"a b c",
			"a b:me c",
			"x a y b z c",
			"x a y b:me z c",
		],
		["the paragraph moved", "a b c", "a b:me c", "b a c", "b:me a c"],
		["the last one edited", "a b", "a b:me", "a:they b", "a:they b:me"],
		["one split in two", "a b c", "a b:m e c", "a:they b c", "a:they b:m e c"],
		["two made one", "a b c", "a:me c", "a b c:they", "a:me c:they"],
		["one put in between", "a b", "a n b", "a b:they", "a n b:they"],
		["one put in at the start", "a b", "n a b", "a b:they", "n a b:they"],
		["nothing written", "a b", "a b", "a:they b", "a:they b"],
		["the same written by both", "a b", "a b:me", "a:they b:me", "a:they b:me"],
		["split alike by both", "a b", "a:m e b", "a:m e b:they", "a:m e b:they"],
		["deleted by both", "a b c", "a c", "a c:they", "a c:they"],
		["put in by both", "a b", "a n b", "a n b:they", "a n b:they"],
	])("keeps what was written: %s", (_case, base, mine, theirs, words) => {
		expect(merge(base, mine, theirs)).toEqual({ words, isMineKept: true });
	});

	it.each([
		["the same paragraph edited", "a b c", "a b:me c", "a b:they c"],
		["the paragraph deleted", "a b c", "a b:me c", "a c"],
		["what was deleted edited", "a b c", "a c", "a b:they c"],
		["two made one, the second edited", "a b c", "a:me c", "a:me b:they c"],
		["a block put in between two of them", "a b c", "a:m b:e c", "a x b c"],
	])("gives way: %s", (_case, base, mine, theirs) => {
		expect(merge(base, mine, theirs)).toEqual({
			words: theirs,
			isMineKept: false,
		});
	});
});
