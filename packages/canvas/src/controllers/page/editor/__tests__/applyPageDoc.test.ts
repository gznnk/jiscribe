import type { ObjectDoc, CanvasDoc } from "@jiscribe/doc";
import { EditorState, TextSelection } from "prosemirror-state";
import { describe, expect, it } from "vitest";

import {
	createFileOfBlocks,
	createParagraph,
} from "../../__tests__/support/createPageDoc";
import { applyPageDoc } from "../applyPageDoc";
import { createPageNode } from "../createPageNode";

const createState = (page: CanvasDoc) =>
	EditorState.create({ doc: createPageNode(page) });

const takeIn = (state: EditorState, page: CanvasDoc) =>
	applyPageDoc(state, createPageNode(page));

/** Paragraphs whose ids and texts are the words given. */
const paragraphs = (...words: string[]): ObjectDoc[] =>
	words.map((word) => createParagraph(word, { text: word }));

const wordsOf = (state: EditorState) =>
	state.doc.children.map((block) => block.textContent);

/** Selects the first occurrence of a word that is a paragraph of its own. */
const selectWord = (state: EditorState, word: string) => {
	let selected = state;
	state.doc.forEach((block, position) => {
		if (selected === state && block.textContent === word) {
			const from = position + 1;
			selected = state.apply(
				state.tr.setSelection(
					TextSelection.create(state.doc, from, from + word.length),
				),
			);
		}
	});
	return selected;
};

const selectedText = ({ doc, selection }: EditorState) =>
	doc.textBetween(selection.from, selection.to);

describe("applyPageDoc", () => {
	it("changes nothing for a version that says the same in other words", () => {
		const state = createState(
			createFileOfBlocks([createParagraph("p1", { text: "one" })]),
		);
		const respelled = createFileOfBlocks(
			[createParagraph("p1", { kind: "body", listLevel: 0, text: "one" })],
			{ headingNumbers: false },
		);
		expect(takeIn(state, respelled)).toBe(state);
	});

	it.each([
		["one block edited", ["a", "b", "c"], ["a", "x", "c"]],
		["blocks put in front", ["b", "c"], ["a", "b", "c"]],
		["blocks added at the end", ["a", "b"], ["a", "b", "c"]],
		["blocks taken out in between", ["a", "b", "c", "d"], ["a", "d"]],
		["every block another one", ["a", "b"], ["x", "y", "z"]],
		["one more of the same", ["a", "a"], ["a", "a", "a"]],
		["one less of the same", ["a", "a", "a"], ["a", "a"]],
	])("takes in %s", (_change, words, nextWords) => {
		const state = createState(createFileOfBlocks(paragraphs(...words)));
		const page = createFileOfBlocks(paragraphs(...nextWords));
		const nextState = takeIn(state, page);
		expect(wordsOf(nextState)).toEqual(nextWords);
		expect(nextState.doc.eq(createPageNode(page))).toBe(true);
	});

	it.each([
		["before", ["edited", "selected", "after"]],
		["after", ["before", "selected", "edited", "added"]],
	])(
		"keeps what is selected when the page changes %s it",
		(_side, nextWords) => {
			const state = selectWord(
				createState(
					createFileOfBlocks(paragraphs("before", "selected", "after")),
				),
				"selected",
			);
			const nextState = takeIn(
				state,
				createFileOfBlocks(paragraphs(...nextWords)),
			);
			expect(wordsOf(nextState)).toEqual(nextWords);
			expect(selectedText(nextState)).toBe("selected");
		},
	);

	it("goes on with the nodes on screen of what is the same between two changes", () => {
		const state = createState(
			createFileOfBlocks(paragraphs("a", "b", "c", "d", "e")),
		);
		const nextState = takeIn(
			state,
			createFileOfBlocks(paragraphs("x", "c", "new", "b", "d", "y")),
		);
		expect(wordsOf(nextState)).toEqual(["x", "c", "new", "b", "d", "y"]);
		const [, b, c, d] = state.doc.children;
		expect(nextState.doc.child(1)).toBe(c);
		expect(nextState.doc.child(3)).toBe(b);
		expect(nextState.doc.child(4)).toBe(d);
	});

	it("takes in headingNumbers, alone and with a change of the blocks", () => {
		const state = selectWord(
			createState(createFileOfBlocks(paragraphs("a", "b"))),
			"b",
		);
		const numbered = takeIn(
			state,
			createFileOfBlocks(paragraphs("a", "b"), { headingNumbers: true }),
		);
		expect(numbered.doc.attrs.headingNumbers).toBe(true);
		expect(selectedText(numbered)).toBe("b");

		const edited = takeIn(numbered, createFileOfBlocks(paragraphs("a", "c")));
		expect(edited.doc.attrs.headingNumbers).toBe(false);
		expect(wordsOf(edited)).toEqual(["a", "c"]);
	});
});
