import type { ObjectDoc } from "@jiscribe/doc";
import { describe, expect, it } from "vitest";

import type { TextPlace } from "./support/pageStates";
import {
	createPageState,
	describePage,
	paragraphOf,
	selectBlock,
	selectText,
} from "./support/pageStates";
import {
	createFileOfBlocks,
	createUnknownBlock,
} from "../../__tests__/support/createPageDoc";
import { applyPageDoc } from "../applyPageDoc";
import { createPageNode } from "../createPageNode";
import { calcFollowedOffset } from "../followSelection";

/** Splits `see |the| guide` into the text and where the bars are in it. */
const readBars = (marked: string) => {
	const [before, ...rest] = marked.split("|");
	const offsets = rest.map(
		(_part, i) => [before, ...rest].slice(0, i + 1).join("").length,
	);
	return { text: marked.replaceAll("|", ""), offsets };
};

describe("calcFollowedOffset: a caret", () => {
	it.each([
		["words put in in front", "see the |guide", "Please see the |guide"],
		["words put in behind", "see the |guide", "see the |guide now"],
		["words put in right in front of it", "one |two", "one |new two"],
		["typed at the end, words put in in front", "one two|", "zero one two|"],
		["the word before it taken out", "the big |blue car", "the |blue car"],
		["the word before it replaced", "a small |sample here", "a |sample here"],
		[
			"the word it is in replaced by a shorter one",
			"a lengthy| word x",
			"a big| word x",
		],
		[
			"Japanese, the word before it taken out",
			"次の新しい|新聞を読む",
			"次の|新聞を読む",
		],
		["the text gone", "one|", "|"],
		["the letters around it changed, up to an emoji", "ab|c", "a😀|"],
	])("%s", (_change, previous, next) => {
		const { text, offsets } = readBars(previous);
		const expected = readBars(next);
		expect(calcFollowedOffset(text, expected.text, offsets[0], false)).toBe(
			expected.offsets[0],
		);
	});
});

describe("applyPageDoc: what is selected on a page changed elsewhere", () => {
	type Row = [
		change: string,
		selection: [TextPlace, TextPlace?],
		nextBlocks: ObjectDoc[],
		expected: string[],
	];
	const blocks = [
		paragraphOf("body", "a", "first"),
		paragraphOf("body", "b", "see the guide"),
		paragraphOf("body", "c", "last"),
	];
	const [a, , c] = blocks;
	const bSaying = (text: string) => paragraphOf("body", "b", text);

	it.each<Row>([
		[
			"words put in right in front of selected ones stay out",
			[
				["b", 4],
				["b", 7],
			],
			[a, bSaying("see now the guide"), c],
			["a body: first", "b body: see now |the| guide", "c body: last"],
		],
		[
			"words put in right behind selected ones stay out",
			[
				["b", 4],
				["b", 7],
			],
			[a, bSaying("see the small guide"), c],
			["a body: first", "b body: see |the| small guide", "c body: last"],
		],
		[
			"the selected words taken out leave a caret",
			[
				["b", 4],
				["b", 8],
			],
			[a, bSaying("see guide"), c],
			["a body: first", "b body: see |guide", "c body: last"],
		],
		[
			"a paragraph put in front moves nothing",
			[["b", 4]],
			[paragraphOf("body", "z", "new"), ...blocks],
			[
				"z body: new",
				"a body: first",
				"b body: see |the guide",
				"c body: last",
			],
		],
		[
			"a paragraph moved takes the caret along",
			[["b", 4]],
			[bSaying("see the guide"), a, c],
			["b body: see |the guide", "a body: first", "c body: last"],
		],
		[
			"the caret of a paragraph gone is at the end of the one before",
			[["b", 4]],
			[a, c],
			["a body: first|", "c body: last"],
		],
		[
			"the caret of the first one gone is at the start of the one after",
			[["a", 4]],
			blocks.slice(1),
			["b body: |see the guide", "c body: last"],
		],
		[
			"a selection begun in a paragraph gone begins behind it",
			[
				["b", 4],
				["c", 2],
			],
			[a, c],
			["a body: first", "c body: |la|st"],
		],
		[
			"a selection over nothing but paragraphs gone is a caret",
			[
				["b", 0],
				["b", 13],
			],
			[a, c],
			["a body: first|", "c body: last"],
		],
		[
			"a selection made backwards stays one",
			[
				["b", 7],
				["b", 4],
			],
			[a, bSaying("now see the guide"), c],
			["a body: first", "b body: now see |the| guide", "c body: last"],
		],
	])("%s", (_change, [anchor, head], nextBlocks, expected) => {
		const state = selectText(createPageState(blocks), anchor, head);
		const nextState = applyPageDoc(
			state,
			createPageNode(createFileOfBlocks(nextBlocks)),
		);
		expect(describePage(nextState)).toEqual(expected);
		const { selection } = nextState;
		if (!selection.empty) {
			expect(selection.head < selection.anchor).toBe(
				state.selection.head < state.selection.anchor,
			);
		}
	});

	it("keeps a block selected that it does not know, for as long as it is there", () => {
		const chart = createUnknownBlock("x", "chart");
		const state = selectBlock(createPageState([a, chart]), "x");
		const takeIn = (nextBlocks: ObjectDoc[]) =>
			describePage(
				applyPageDoc(state, createPageNode(createFileOfBlocks(nextBlocks))),
			);
		expect(takeIn([c, a, chart])[2]).toBe("x unknown selected");
		expect(takeIn([a, c])).toEqual(["a body: first|", "c body: last"]);
	});
});
