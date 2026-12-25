import type { ObjectDoc } from "@jiscribe/doc";
import { undo, undoDepth } from "prosemirror-history";
import type { EditorState, Transaction } from "prosemirror-state";
import { AllSelection } from "prosemirror-state";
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
import {
	createInsertedTextTransaction,
	createTypedTextTransaction,
} from "../insertText";
import {
	createBackspaceTransaction,
	createDeleteTransaction,
} from "../joinParagraph";
import {
	createEnterTransaction,
	createLeaveCodeTransaction,
	createLineBreakTransaction,
} from "../splitParagraph";

/** What the keys do to the text (1.3 of the design), each page read back from its file after. */

type Command = (state: EditorState) => Transaction | null;

const META = { name: "note" } as ObjectDoc["meta"];

type Row = [
	what: string,
	blocks: ObjectDoc[],
	selection: [TextPlace, TextPlace?],
	expected: string[],
];

const testRows = (command: Command, rows: Row[]): void => {
	it.each(rows)("%s", (_what, blocks, [anchor, head], expected) => {
		const state = selectText(createPageState(blocks), anchor, head);
		const nextState = applyOrKeep(state, command(state));
		expect(describePage(nextState)).toEqual(expected);
		expectReadBack(nextState);
	});
};

describe("Enter", () => {
	testRows(createEnterTransaction, [
		[
			"splits in the middle, into two of the kind and level",
			[paragraphOf("bullet", "a", "onetwo", 2)],
			[["a", 3]],
			["a bullet 2: one", "new bullet 2: |two"],
		],
		[
			"goes on in running text behind a title",
			[paragraphOf("title", "a", "one")],
			[["a", 3]],
			["a title: one", "new body: |"],
		],
		[
			"goes on in running text behind a heading",
			[paragraphOf("heading2", "a", "one")],
			[["a", 3]],
			["a heading2: one", "new body: |"],
		],
		[
			"goes on in the kind behind any other",
			[paragraphOf("quote", "a", "one")],
			[["a", 3]],
			["a quote: one", "new quote: |"],
		],
		[
			"puts running text above a heading at its start, the text keeping its id",
			[paragraphOf("heading1", "a", "one")],
			[["a", 0]],
			["new body: ", "a heading1: |one"],
		],
		[
			"puts one of the kind above any other at its start",
			[paragraphOf("numbered", "a", "one", 1)],
			[["a", 0]],
			["new numbered 1: ", "a numbered 1: |one"],
		],
		[
			"brings an empty list item one level up",
			[paragraphOf("bullet", "a", "", 2)],
			[["a", 0]],
			["a bullet 1: |"],
		],
		[
			"makes an empty item of the outermost level running text",
			[paragraphOf("numbered", "a")],
			[["a", 0]],
			["a body: |"],
		],
		[
			"makes an empty heading running text",
			[paragraphOf("heading3", "a")],
			[["a", 0]],
			["a body: |"],
		],
		[
			"adds a paragraph to an empty one of running text",
			[paragraphOf("body", "a")],
			[["a", 0]],
			["a body: ", "new body: |"],
		],
		[
			"splits where the selected text was, whatever it empties",
			[paragraphOf("bullet", "a", "one"), paragraphOf("body", "b", "two")],
			[
				["a", 0],
				["b", 3],
			],
			["new body: ", "new body: |"],
		],
		[
			"puts a line in code",
			[paragraphOf("code", "a", "ab")],
			[["a", 1]],
			["a code: a\n|b"],
		],
		[
			"starts an empty last line of code",
			[paragraphOf("code", "a", "ab")],
			[["a", 2]],
			["a code: ab\n|"],
		],
		[
			"leaves code from an empty last line, which goes",
			[paragraphOf("code", "a", "ab\n"), paragraphOf("quote", "b", "c")],
			[["a", 3]],
			["a code: ab", "new body: |", "b quote: c"],
		],
		[
			"makes empty code running text",
			[paragraphOf("code", "a")],
			[["a", 0]],
			["a body: |"],
		],
	]);

	it("leaves id and meta with the part in front, and with the text where nothing is", () => {
		const withMeta = { ...paragraphOf("body", "a", "ab"), meta: META };
		const split = (offset: number) => {
			const state = selectText(createPageState([withMeta]), ["a", offset]);
			return readBlocks(applyOrKeep(state, createEnterTransaction(state)));
		};
		expect(split(1)).toMatchObject([
			{ id: "a", meta: META, text: "a" },
			{ text: "b" },
		]);
		expect(split(1)[1].meta).toBeUndefined();
		expect(split(0)[0].meta).toBeUndefined();
		expect(split(0)[1]).toMatchObject({ id: "a", meta: META, text: "ab" });
	});

	it("has the next letter plain, whatever the ones before were", () => {
		const bold = paragraphOf("body", "a", [{ text: "ab", fontWeight: "bold" }]);
		const state = selectText(createPageState([bold]), ["a", 2]);
		const splitState = applyOrKeep(state, createEnterTransaction(state));
		const typedState = applyOrKeep(
			splitState,
			createTypedTextTransaction(splitState, "x"),
		);
		expect(readBlocks(typedState)[1]).toMatchObject({ text: "x" });
	});

	it("puts running text under a block that is selected", () => {
		const state = selectBlock(
			createPageState([
				createUnknownBlock("x", "chart"),
				paragraphOf("body", "a"),
			]),
			"x",
		);
		const nextState = applyOrKeep(state, createEnterTransaction(state));
		expect(describePage(nextState)).toEqual([
			"x unknown",
			"new body: |",
			"a body: ",
		]);
		expectReadBack(nextState);
	});
});

describe("Shift+Enter", () => {
	testRows(createLineBreakTransaction, [
		[
			"breaks the line within the paragraph",
			[paragraphOf("heading1", "a", "ab")],
			[["a", 1]],
			["a heading1: a\n|b"],
		],
		[
			"puts a line in code, also at its empty end",
			[paragraphOf("code", "a", "a\n")],
			[["a", 2]],
			["a code: a\n\n|"],
		],
	]);

	it("keeps the format for the next letter, but not a link", () => {
		const text = [
			{ text: "ab", fontWeight: "bold", link: "https://example.com/" },
		];
		const state = selectText(
			createPageState([paragraphOf("body", "a", text)]),
			["a", 2],
		);
		const brokenState = applyOrKeep(state, createLineBreakTransaction(state));
		const typedState = applyOrKeep(
			brokenState,
			createTypedTextTransaction(brokenState, "x"),
		);
		expect(readBlocks(typedState)[0]).toMatchObject({
			text: [text[0], { text: "\nx", fontWeight: "bold" }],
		});
	});
});

describe("Ctrl+Enter", () => {
	testRows(createLeaveCodeTransaction, [
		[
			"leaves code from anywhere in it",
			[paragraphOf("code", "a", "ab")],
			[["a", 1]],
			["a code: ab", "new body: |"],
		],
		[
			"does nothing in other text",
			[paragraphOf("body", "a", "ab")],
			[["a", 1]],
			["a body: a|b"],
		],
	]);
});

describe("Backspace", () => {
	testRows(createBackspaceTransaction, [
		[
			"brings a list item one level up at its start",
			[paragraphOf("bullet", "a", "one", 2)],
			[["a", 0]],
			["a bullet 1: |one"],
		],
		[
			"makes another kind running text at its start",
			[paragraphOf("body", "a", "one"), paragraphOf("quote", "b", "two")],
			[["b", 0]],
			["a body: one", "b body: |two"],
		],
		[
			"makes code running text, its lines line breaks",
			[paragraphOf("code", "a", "one\ntwo")],
			[["a", 0]],
			["a body: |one\ntwo"],
		],
		[
			"joins running text onto the one before, which keeps its kind and its id",
			[paragraphOf("heading1", "a", "one"), paragraphOf("body", "b", "two")],
			[["b", 0]],
			["a heading1: one|two"],
		],
		[
			"deletes an empty one before instead",
			[paragraphOf("heading1", "a"), paragraphOf("body", "b", "two")],
			[["b", 0]],
			["b body: |two"],
		],
		[
			"joins onto code, line breaks as lines",
			[paragraphOf("code", "a", "one"), paragraphOf("body", "b", "two\nthree")],
			[["b", 0]],
			["a code: one|two\nthree"],
		],
		[
			"selects a block it does not know first",
			[createUnknownBlock("x", "chart"), paragraphOf("body", "a", "one")],
			[["a", 0]],
			["x unknown selected", "a body: one"],
		],
		[
			"does nothing at the start of the page",
			[paragraphOf("body", "a", "one")],
			[["a", 0]],
			["a body: |one"],
		],
		[
			"leaves a letter to the browser",
			[paragraphOf("body", "a", "one")],
			[["a", 2]],
			["a body: on|e"],
		],
		[
			"deletes what is selected across paragraphs, the first keeping its kind and id",
			[
				paragraphOf("heading1", "a", "one"),
				paragraphOf("body", "b", "two"),
				paragraphOf("quote", "c", "three"),
				paragraphOf("body", "d"),
			],
			[
				["a", 1],
				["c", 2],
			],
			["a heading1: o|ree", "d body: "],
		],
		[
			"deletes from code into a paragraph, and the other way",
			[paragraphOf("code", "a", "one\ntwo"), paragraphOf("body", "b", "c\nd")],
			[
				["a", 4],
				["b", 0],
			],
			["a code: one\n|c\nd"],
		],
		[
			"leaves one empty paragraph of a whole page",
			[paragraphOf("heading1", "a", "one"), paragraphOf("quote", "b", "two")],
			[
				["a", 0],
				["b", 3],
			],
			["new body: |"],
		],
	]);

	it("drops the marks of what it joins onto code", () => {
		const blocks = [
			paragraphOf("code", "a", "one"),
			paragraphOf("body", "b", [{ text: "two", fontWeight: "bold" }]),
		];
		const state = selectText(createPageState(blocks), ["b", 0]);
		const nextState = applyOrKeep(state, createBackspaceTransaction(state));
		expect(readBlocks(nextState)).toMatchObject([{ text: "onetwo" }]);
	});

	it("deletes a block that is selected, and leaves an empty page a paragraph", () => {
		const state = selectBlock(
			createPageState([createUnknownBlock("x", "chart")]),
			"x",
		);
		const nextState = applyOrKeep(state, createBackspaceTransaction(state));
		expect(describePage(nextState)).toEqual(["new body: |"]);
		expectReadBack(nextState);
	});

	it("deletes everything there is to one empty paragraph, of one heading too", () => {
		const state = createPageState([paragraphOf("heading1", "a", "one")]);
		const allSelected = state.apply(
			state.tr.setSelection(new AllSelection(state.doc)),
		);
		expect(
			describePage(
				applyOrKeep(allSelected, createBackspaceTransaction(allSelected)),
			),
		).toEqual(["new body: |"]);
	});
});

describe("Delete", () => {
	testRows(createDeleteTransaction, [
		[
			"joins the next onto this one, which keeps its kind and its id",
			[paragraphOf("quote", "a", "one"), paragraphOf("heading1", "b", "two")],
			[["a", 3]],
			["a quote: one|two"],
		],
		[
			"joins code, its lines line breaks",
			[paragraphOf("body", "a", "one"), paragraphOf("code", "b", "two\nthree")],
			[["a", 3]],
			["a body: one|two\nthree"],
		],
		[
			"selects a block it does not know first",
			[paragraphOf("body", "a", "one"), createUnknownBlock("x", "chart")],
			[["a", 3]],
			["a body: one", "x unknown selected"],
		],
		[
			"does nothing at the end of the page",
			[paragraphOf("body", "a", "one")],
			[["a", 3]],
			["a body: one|"],
		],
	]);
});

describe("typing over a selection across paragraphs", () => {
	it("leaves the letters in the first, as the ones they replace were", () => {
		const blocks = [
			paragraphOf(
				"body",
				"a",
				["one", "two"].map((text) => ({ text, fontWeight: "bold" })),
			),
			paragraphOf("quote", "b", [{ text: "three", fontWeight: "bold" }]),
		];
		const state = selectText(createPageState(blocks), ["a", 3], ["b", 2]);
		const nextState = applyOrKeep(
			state,
			createTypedTextTransaction(state, "x"),
		);
		expect(readBlocks(nextState)).toEqual([
			{ ...blocks[0], text: [{ text: "onexree", fontWeight: "bold" }] },
		]);
		expectReadBack(nextState);
	});

	it("leaves them in the format of the words, not of the letter before", () => {
		const state = selectText(
			createPageState([
				paragraphOf("body", "a", [
					{ text: "one" },
					{ text: "two", fontWeight: "bold" },
				]),
			]),
			["a", 3],
			["a", 6],
		);
		const nextState = applyOrKeep(
			state,
			createTypedTextTransaction(state, "x"),
		);
		expect(readBlocks(nextState)).toMatchObject([
			{ text: [{ text: "one" }, { text: "x", fontWeight: "bold" }] },
		]);
	});
});

describe("a block of many lines made one of another type", () => {
	const lines = paragraphOf("code", "b", "1\n2\n3\n4");
	it.each<[string, ObjectDoc[], [TextPlace, TextPlace?], Command]>([
		[
			"code joined onto a paragraph",
			[paragraphOf("body", "a", "a"), lines],
			[["a", 1]],
			createDeleteTransaction,
		],
		[
			"a paragraph joined onto code",
			[paragraphOf("code", "a", "a"), { ...lines, kind: "body" } as ObjectDoc],
			[["a", 1]],
			createDeleteTransaction,
		],
		["code made running text", [lines], [["b", 0]], createBackspaceTransaction],
	])("is by one step, however many: %s", (_what, blocks, places, command) => {
		const state = selectText(createPageState(blocks), ...places);
		const { transactions } = state.applyTransaction(command(state)!);
		expect(transactions.map(({ steps }) => steps.length)).toEqual([1]);
	});
});

describe("a selected block it does not know, deleted", () => {
	const chart = (id: string) => createUnknownBlock(id, "chart");
	const commands = {
		Backspace: createBackspaceTransaction,
		Delete: createDeleteTransaction,
	};
	it.each(
		(["Backspace", "Delete"] as const).flatMap((key) => [
			{ key, ids: ["x", "y"], deletedId: "x", left: ["y unknown selected"] },
			{ key, ids: ["x", "y"], deletedId: "y", left: ["x unknown selected"] },
			{
				key,
				ids: ["x", "y", "z"],
				deletedId: "y",
				left: ["x unknown", "z unknown selected"],
			},
		]),
	)(
		"by $key, $deletedId of $ids goes by itself",
		({ key, ids, deletedId, left }) => {
			const state = selectBlock(createPageState(ids.map(chart)), deletedId);
			const nextState = applyOrKeep(state, commands[key](state));
			expect(describePage(nextState)).toEqual(left);
			expectReadBack(nextState);
		},
	);
});

describe("text brought in", () => {
	const insert =
		(text: string): Command =>
		(state) =>
			createInsertedTextTransaction(state, text);

	testRows(insert("x\r\n\n  \n- y\nz"), [
		[
			"goes in a paragraph for each line there is something on",
			[paragraphOf("quote", "a", "onetwo")],
			[["a", 3]],
			["a quote: onex", "new body: - y", "new body: z|two"],
		],
		[
			"takes the place of what is selected",
			[paragraphOf("body", "a", "one"), paragraphOf("body", "b", "two")],
			[
				["a", 1],
				["b", 2],
			],
			["a body: ox", "new body: - y", "new body: z|o"],
		],
		[
			"goes into code as it is, in one run",
			[paragraphOf("code", "a", "ab")],
			[["a", 1]],
			["a code: ax\n\n  \n- y\nz|b"],
		],
	]);

	testRows(insert("\r\n\n"), [
		[
			"goes into code though it is line breaks alone",
			[paragraphOf("code", "a", "abc")],
			[
				["a", 1],
				["a", 2],
			],
			["a code: a\n\n|c"],
		],
	]);

	testRows(insert(" word "), [
		[
			"of one line goes into the paragraph, spaces and all",
			[paragraphOf("heading1", "a", "ab")],
			[["a", 1]],
			["a heading1: a word |b"],
		],
	]);

	testRows(insert("\n \n"), [
		[
			"changes nothing where there is nothing in it",
			[paragraphOf("body", "a", "one"), paragraphOf("body", "b", "two")],
			[
				["a", 1],
				["b", 2],
			],
			["a body: o|ne", "b body: tw|o"],
		],
	]);

	it("goes in below a block that is selected, which stays", () => {
		const state = selectBlock(
			createPageState([
				createUnknownBlock("x", "chart"),
				paragraphOf("body", "a"),
			]),
			"x",
		);
		const nextState = applyOrKeep(state, insert("y\nz")(state));
		expect(describePage(nextState)).toEqual([
			"x unknown",
			"new body: y",
			"new body: z|",
			"a body: ",
		]);
		expectReadBack(nextState);
	});

	it("brings the ids of its paragraphs along, nothing being left to give each", () => {
		const state = createPageState([paragraphOf("body", "a", "one")]);
		const { transactions } = state.applyTransaction(insert("x\ny\nz")(state)!);
		expect(transactions).toHaveLength(1);
	});

	it("is one undo step, with the ids it was given", () => {
		const state = createPageState([paragraphOf("body", "a", "one")]);
		const nextState = applyOrKeep(state, insert("x\ny")(state));
		expect(undoDepth(nextState)).toBe(1);
		undo(nextState, (transaction) => {
			expect(transaction.doc.eq(state.doc)).toBe(true);
		});
		expect.assertions(2);
	});
});
