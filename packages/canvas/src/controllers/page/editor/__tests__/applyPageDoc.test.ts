import type { ObjectDoc, PageDoc } from "@jiscribe/doc";
import { EditorState, TextSelection } from "prosemirror-state";
import { describe, expect, it } from "vitest";

import {
	createPageDoc,
	createParagraph,
} from "../../__tests__/support/createPageDoc";
import { applyPageDoc } from "../applyPageDoc";
import { createPageNode } from "../createPageNode";

const readEmptyPageParagraph = () => createParagraph("shown");

const createState = (page: PageDoc) =>
	EditorState.create({ doc: createPageNode(page, readEmptyPageParagraph) });

const takeIn = (state: EditorState, page: PageDoc) =>
	applyPageDoc(state, createPageNode(page, readEmptyPageParagraph));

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
			createPageDoc([createParagraph("p1", { text: "one" })]),
		);
		const respelled = createPageDoc(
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
		const state = createState(createPageDoc(paragraphs(...words)));
		const page = createPageDoc(paragraphs(...nextWords));
		const nextState = takeIn(state, page);
		expect(wordsOf(nextState)).toEqual(nextWords);
		expect(nextState.doc.eq(createPageNode(page, readEmptyPageParagraph))).toBe(
			true,
		);
	});

	it.each([
		["before", ["edited", "selected", "after"]],
		["after", ["before", "selected", "edited", "added"]],
	])(
		"keeps what is selected when the page changes %s it",
		(_side, nextWords) => {
			const state = selectWord(
				createState(createPageDoc(paragraphs("before", "selected", "after"))),
				"selected",
			);
			const nextState = takeIn(state, createPageDoc(paragraphs(...nextWords)));
			expect(wordsOf(nextState)).toEqual(nextWords);
			expect(selectedText(nextState)).toBe("selected");
		},
	);

	it("takes in headingNumbers, alone and with a change of the blocks", () => {
		const state = selectWord(
			createState(createPageDoc(paragraphs("a", "b"))),
			"b",
		);
		const numbered = takeIn(
			state,
			createPageDoc(paragraphs("a", "b"), { headingNumbers: true }),
		);
		expect(numbered.doc.attrs.headingNumbers).toBe(true);
		expect(selectedText(numbered)).toBe("b");

		const edited = takeIn(numbered, createPageDoc(paragraphs("a", "c")));
		expect(edited.doc.attrs.headingNumbers).toBe(false);
		expect(wordsOf(edited)).toEqual(["a", "c"]);
	});
});
