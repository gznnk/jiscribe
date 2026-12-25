import { undo, undoDepth } from "prosemirror-history";
import { TextSelection } from "prosemirror-state";
import { describe, expect, it } from "vitest";

import { expectReadBack } from "../../__tests__/support/expectReadBack";
import {
	createPageState,
	describePage,
	paragraphOf,
	readBlocks,
} from "../../__tests__/support/pageStates";
import { pageSchema } from "../../pageSchema";

const { paragraph } = pageSchema.nodes;

describe("createParagraphRepairPlugin", () => {
	it("gives the later of two paragraphs of one id a new one", () => {
		const state = createPageState([
			paragraphOf("body", "a", "one"),
			paragraphOf("body", "b", "two"),
		]);
		const copy = paragraph.create({ id: "b" }, pageSchema.text("copy"));
		const nextState = state.apply(state.tr.insert(0, copy));
		expect(describePage(nextState)[0]).toBe("b body: copy");
		const ids = readBlocks(nextState).map(({ id }) => id);
		expect(ids.slice(0, 2)).toEqual(["b", "a"]);
		expect(new Set(ids).size).toBe(3);
	});

	it("does it in the step of the change it follows", () => {
		const state = createPageState([paragraphOf("body", "a", "one")]);
		const nextState = state.apply(state.tr.insert(0, paragraph.create()));
		expect(undoDepth(nextState)).toBe(1);
		let undoneState = nextState;
		undo(nextState, (transaction) => {
			undoneState = nextState.apply(transaction);
		});
		expect(undoneState.doc.eq(state.doc)).toBe(true);
	});

	it("makes a newline among the characters of a paragraph a line break, and none in code", () => {
		const state = createPageState([
			paragraphOf("body", "a", "ab"),
			paragraphOf("code", "b", "cd"),
		]);
		const nextState = state.apply(
			state.tr.insertText("\n\n", 2).insertText("\n", 8),
		);
		expect(nextState.doc.child(0).toString()).toBe(
			'paragraph("a", hardBreak, hardBreak, "b")',
		);
		expect(nextState.doc.child(1).textContent).toContain("\n");
		expectReadBack(nextState);
	});

	it("gives the paragraph an empty page shows an id once it is written in, not before", () => {
		const state = createPageState([]);
		expect(readBlocks(state)).toEqual([]);
		const unwritten = state.apply(
			state.tr.setDocAttribute("headingNumbers", true),
		);
		expect(unwritten.doc.child(0).attrs.id).toBeNull();
		const written = state.apply(
			state.tr.setSelection(TextSelection.create(state.doc, 1)).insertText("x"),
		);
		expect(readBlocks(written)).toMatchObject([{ text: "x" }]);
		expectReadBack(written);
	});
});
