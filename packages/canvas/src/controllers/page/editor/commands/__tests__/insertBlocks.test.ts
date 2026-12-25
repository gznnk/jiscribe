import type { ObjectDoc, ParagraphDoc } from "@jiscribe/doc";
import { undo, undoDepth } from "prosemirror-history";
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
import { convertBlockToNode } from "../../pageNodeConversion";
import { deleteSelectedText } from "../deleteSelectedText";
import { createInsertedBlocksTransaction } from "../insertBlocks";

const insert = (
	state: EditorState,
	blocks: ObjectDoc[],
	codeText?: string,
): EditorState =>
	applyOrKeep(
		state,
		createInsertedBlocksTransaction(
			state,
			blocks.map(convertBlockToNode),
			codeText,
		),
	);

/** A block without an id, as another program's is. */
const foreign = (...fields: [ParagraphDoc["kind"], string, number?]) => {
	const [kind, text, listLevel] = fields;
	return { ...paragraphOf(kind, "", text, listLevel), id: null as never };
};

const chart = createUnknownBlock("x", "chart");

describe("createInsertedBlocksTransaction", () => {
	it.each<
		[string, ObjectDoc[], [TextPlace, TextPlace?], ObjectDoc[], string[]]
	>([
		[
			"takes the place of an empty paragraph of running text",
			[paragraphOf("body", "a"), paragraphOf("body", "b")],
			[["a", 0]],
			[foreign("heading1", "x"), foreign("bullet", "y", 2)],
			["a heading1: x", "new bullet 2: y|", "b body: "],
		],
		[
			"goes on in the text around the caret with its first and its last",
			[paragraphOf("quote", "a", "onetwo")],
			[["a", 3]],
			[foreign("heading1", "x"), foreign("body", ""), foreign("bullet", "z")],
			["a quote: onex", "new body: ", "new bullet: z|two"],
		],
		[
			"stays in an empty paragraph of another kind",
			[paragraphOf("heading1", "a")],
			[["a", 0]],
			[foreign("bullet", "x")],
			["a heading1: x|"],
		],
		[
			"leaves the text behind code of several a paragraph of its kind",
			[paragraphOf("bullet", "a", "onetwo", 1)],
			[["a", 3]],
			[foreign("body", "x"), foreign("code", "y\nz")],
			["a bullet 1: onex", "new code: y\nz|", "new bullet 1: two"],
		],
		[
			"adds nothing behind code where no text is",
			[paragraphOf("body", "a", "one")],
			[["a", 3]],
			[foreign("body", "x"), foreign("code", "y")],
			["a body: onex", "new code: y|"],
		],
		[
			"puts code alone into the sentence, its lines as line breaks",
			[paragraphOf("body", "a", "onetwo")],
			[["a", 3]],
			[foreign("code", "x\ny")],
			["a body: onex\ny|two"],
		],
		[
			"goes into code as one run of text",
			[paragraphOf("code", "a", "ab")],
			[["a", 1]],
			[foreign("heading1", "x"), foreign("code", " y\n"), foreign("body", "")],
			["a code: ax\n y\n\n|b"],
		],
		[
			"takes the place of what is selected across paragraphs",
			[
				paragraphOf("body", "a", "one"),
				chart,
				paragraphOf("heading1", "b", "two"),
			],
			[
				["a", 1],
				["b", 1],
			],
			[foreign("bullet", "x"), foreign("bullet", "y")],
			["a body: ox", "new bullet: y|wo"],
		],
		[
			"takes the place of a whole page",
			[paragraphOf("heading1", "a", "one"), paragraphOf("body", "b", "two")],
			[
				["a", 0],
				["b", 3],
			],
			[foreign("bullet", "x")],
			["new bullet: x|"],
		],
		[
			"changes nothing where there is nothing in it",
			[paragraphOf("body", "a", "one")],
			[
				["a", 0],
				["a", 2],
			],
			[],
			["a body: |on|e"],
		],
	])("%s", (_name, blocks, [anchor, head], pasted, expected) => {
		const state = selectText(createPageState(blocks), anchor, head);
		const nextState = insert(state, pasted);
		expect(describePage(nextState)).toEqual(expected);
		expectReadBack(nextState);
	});

	it("puts the text given for it into code", () => {
		const state = createPageState([paragraphOf("code", "a")]);
		expect(
			describePage(insert(state, [foreign("body", "x")], "  x\n\ny")),
		).toEqual(["a code:   x\n\ny|"]);
	});

	it("goes in below a block that is selected, which stays", () => {
		const state = selectBlock(
			createPageState([chart, paragraphOf("body", "a")]),
			"x",
		);
		expect(
			describePage(
				insert(state, [foreign("title", "y"), foreign("code", "z")]),
			),
		).toEqual(["x unknown", "new title: y", "new code: z|", "a body: "]);
	});

	it("gives back the ids of what was cut, and new ones the second time", () => {
		const blocks = [
			paragraphOf("body", "a", "one"),
			paragraphOf("heading1", "b", "two"),
			paragraphOf("code", "c", "x"),
			paragraphOf("body", "d", "end"),
		];
		const state = selectText(createPageState(blocks), ["a", 0], ["d", 0]);
		const cutState = applyOrKeep(state, deleteSelectedText(state.tr));
		expect(describePage(cutState)).toEqual(["a body: |end"]);
		const copied = [...blocks.slice(0, 3), paragraphOf("body", "d")];
		const nextState = insert(cutState, copied);
		expect(describePage(nextState)).toEqual([
			"a body: one",
			"b heading1: two",
			"c code: x",
			"d body: |end",
		]);
		expect(describePage(insert(nextState, copied))).toEqual([
			"a body: one",
			"b heading1: two",
			"c code: x",
			"d body: one",
			"new heading1: two",
			"new code: x",
			"new body: |end",
		]);
	});

	it("takes the id and `meta` of the empty paragraph it replaces where it has no other of its own", () => {
		const meta = { note: "n" };
		const state = createPageState([
			{ ...paragraphOf("body", "a"), meta } as unknown as ObjectDoc,
			paragraphOf("body", "b", "x"),
		]);
		const firstOf = (id: string) =>
			readBlocks(insert(state, [paragraphOf("quote", id, "y")]))[0];
		// The same, taken and free.
		expect(firstOf("a")).toMatchObject({ id: "a", meta });
		expect(firstOf("b")).toMatchObject({ id: "a", meta });
		expect(firstOf("c")).toEqual(paragraphOf("quote", "c", "y"));
	});

	it("gives no id twice, nor the page's own", () => {
		const state = createPageState([paragraphOf("body", "a")]);
		expect(
			describePage(
				insert(
					state,
					["page", "c", "c"].map((id) => paragraphOf("body", id, "x")),
				),
			),
		).toEqual(["a body: x", "c body: x", "new body: x|"]);
	});

	it("leaves nothing to be repaired after it, neither ids nor line breaks", () => {
		const state = createPageState([paragraphOf("body", "a", "one")]);
		const { transactions } = state.applyTransaction(
			createInsertedBlocksTransaction(
				state,
				[
					foreign("code", "x\ny"),
					foreign("body", "y"),
					paragraphOf("body", "c", "z"),
					paragraphOf("body", "c", "z"),
				].map(convertBlockToNode),
			)!,
		);
		expect(transactions).toHaveLength(1);
	});

	it("is one undo step", () => {
		const state = createPageState([paragraphOf("body", "a", "onetwo")]);
		let nextState = insert(state, [foreign("body", "x"), foreign("code", "y")]);
		expect(undoDepth(nextState)).toBe(1);
		undo(nextState, (transaction) => {
			nextState = nextState.apply(transaction);
		});
		expect(nextState.doc.eq(state.doc)).toBe(true);
	});
});
