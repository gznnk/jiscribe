import type { ObjectDoc } from "@jiscribe/doc";
import type { EditorState } from "prosemirror-state";
import { describe, expect, it } from "vitest";

import { createUnknownBlock } from "../../../__tests__/support/createPageDoc";
import { expectReadBack } from "../../__tests__/support/expectReadBack";
import type { TextPlace } from "../../__tests__/support/pageStates";
import {
	applyOrKeep,
	createPageState,
	describePage,
	paragraphOf,
	readBlocks,
	selectBlock,
	selectText,
} from "../../__tests__/support/pageStates";
import { findBlockPosition } from "../../followSelection";
import { createMoveTransaction } from "../moveSelectedText";

const moveTo = (state: EditorState, [id, offset]: TextPlace): EditorState =>
	applyOrKeep(
		state,
		createMoveTransaction(
			state,
			findBlockPosition(state.doc, id)! + 1 + offset,
		),
	);

const chart = createUnknownBlock("x", "chart");

describe("createMoveTransaction", () => {
	it.each<[string, ObjectDoc[], [TextPlace, TextPlace], TextPlace, string[]]>([
		[
			"moves a word within its paragraph, behind it",
			[paragraphOf("body", "a", "one two three")],
			[
				["a", 0],
				["a", 4],
			],
			["a", 8],
			["a body: two |one |three"],
		],
		[
			"moves a word to another paragraph",
			[paragraphOf("body", "a", "one two"), paragraphOf("quote", "b", "34")],
			[
				["a", 0],
				["a", 3],
			],
			["b", 1],
			["a body:  two", "b quote: 3|one|4"],
		],
		[
			"moves the ends of two paragraphs, the first staying",
			[
				paragraphOf("heading1", "a", "ab"),
				paragraphOf("quote", "b", "cd"),
				paragraphOf("body", "c", "ef"),
			],
			[
				["a", 1],
				["b", 1],
			],
			["c", 1],
			["a heading1: ad", "c body: e|b", "b quote: c|f"],
		],
		[
			"moves a block it does not know along with the text around it",
			[
				paragraphOf("body", "a", "ab"),
				chart,
				paragraphOf("body", "b", "cd"),
				paragraphOf("body", "c", "ef"),
			],
			[
				["a", 1],
				["b", 1],
			],
			["c", 2],
			["a body: ad", "c body: ef|b", "x unknown", "b body: c|"],
		],
		[
			"puts it into code as one run of text",
			[
				paragraphOf("body", "a", "ab"),
				paragraphOf("body", "b", "cd"),
				paragraphOf("code", "c", "ef"),
			],
			[
				["a", 1],
				["b", 1],
			],
			["c", 1],
			["a body: ad", "c code: e|b\nc|f"],
		],
		[
			"does nothing onto code with a block it does not know",
			[
				paragraphOf("body", "a", "ab"),
				chart,
				paragraphOf("body", "b", "cd"),
				paragraphOf("code", "c", "ef"),
			],
			[
				["a", 1],
				["b", 1],
			],
			["c", 1],
			["a body: a|b", "x unknown", "b body: c|d", "c code: ef"],
		],
		[
			"ends it in code, what stood behind the place staying a paragraph",
			[
				paragraphOf("body", "a", "ab"),
				paragraphOf("code", "b", "cd"),
				paragraphOf("bullet", "c", "efgh", 1),
			],
			[
				["a", 1],
				["b", 1],
			],
			["c", 2],
			["a body: ad", "c bullet 1: ef|b", "b code: c|", "new bullet 1: gh"],
		],
		[
			"ends it in code at the end of a paragraph",
			[
				paragraphOf("body", "a", "ab"),
				paragraphOf("code", "b", "cd"),
				paragraphOf("body", "c", "ef"),
			],
			[
				["a", 1],
				["b", 1],
			],
			["c", 2],
			["a body: ad", "c body: ef|b", "b code: c|"],
		],
		[
			"does nothing onto itself",
			[paragraphOf("body", "a", "abcd")],
			[
				["a", 1],
				["a", 3],
			],
			["a", 2],
			["a body: a|bc|d"],
		],
	])("%s", (_what, blocks, [anchor, head], target, expected) => {
		const state = moveTo(
			selectText(createPageState(blocks), anchor, head),
			target,
		);
		expect(describePage(state)).toEqual(expected);
		expectReadBack(state);
	});

	it.each([
		["a mark", [{ text: "gh", fontWeight: "bold" }]],
		["a line break", [{ text: "g\nh" }]],
	])("ends it in code in front of text with %s", (_what, rest) => {
		const state = moveTo(
			selectText(
				createPageState([
					paragraphOf("body", "a", "ab"),
					paragraphOf("code", "b", "cd"),
					paragraphOf("body", "c", [{ text: "ef" }, ...rest]),
				]),
				["a", 1],
				["b", 1],
			),
			["c", 1],
		);
		expect(readBlocks(state)).toMatchObject([
			{ id: "a", text: "ad" },
			{ id: "c", text: "eb" },
			{ id: "b", kind: "code", text: "c" },
			{
				text: rest[0].text === "gh" ? [{ text: "f" }, ...rest] : "fg\nh",
			},
		]);
		expectReadBack(state);
	});

	it("keeps the meta and the id of a paragraph moved whole with one before it", () => {
		const meta = { name: "note" } as ObjectDoc["meta"];
		const moved = { ...paragraphOf("quote", "b", "cd"), meta };
		const state = moveTo(
			selectText(
				createPageState([
					paragraphOf("body", "a", "ab"),
					moved,
					paragraphOf("body", "c"),
				]),
				["a", 2],
				["b", 2],
			),
			["c", 0],
		);
		expect(readBlocks(state)).toMatchObject([
			{ id: "a", text: "ab" },
			{ id: "c" },
			moved,
		]);
	});

	it("moves a block that is selected beside the paragraph it is dropped on", () => {
		const state = moveTo(
			selectBlock(
				createPageState([chart, paragraphOf("body", "a", "one")]),
				"x",
			),
			["a", 3],
		);
		expect(describePage(state)).toEqual(["a body: one", "x unknown selected"]);
	});

	it("moves nothing where nothing is selected any more", () => {
		const state = createPageState([paragraphOf("body", "a", "one")]);
		expect(moveTo(state, ["a", 2])).toBe(state);
	});
});
