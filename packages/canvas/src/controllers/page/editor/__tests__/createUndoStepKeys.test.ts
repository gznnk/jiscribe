import { undo } from "prosemirror-history";
import type { EditorState, Transaction } from "prosemirror-state";
import { beforeEach, describe, expect, it } from "vitest";

import { createPageState, paragraphOf, selectText } from "./support/pageStates";
import {
	createInsertedTextTransaction,
	createTypedTextTransaction,
} from "../commands/insertText";
import { createBackspaceTransaction } from "../commands/joinParagraph";
import { createEnterTransaction } from "../commands/splitParagraph";
import { createUndoStepKeys } from "../createUndoStepKeys";
import { applyPageTransaction, isOwnStep } from "../pageTransactions";

/**
 * Which changes share a key, against ProseMirror's own history: two do exactly when one
 * undo takes both back. Every change is handed over, as the editor does.
 */

let state: EditorState;
let keys: ReturnType<typeof createUndoStepKeys>;
let time: number;
let isDone: boolean;

/** Applies a change and gives the key it is handed over with. */
const press = (transaction: Transaction, pause = 100): string | null => {
	time += pause;
	state = applyPageTransaction(state, transaction.setTime(time));
	return keys.readNextKey(state, !isOwnStep(transaction));
};
const type = (pause?: number) =>
	press(createTypedTextTransaction(state, "x"), pause);
const enter = () => press(createEnterTransaction(state));
const paste = () => press(createInsertedTextTransaction(state, "one\ntwo")!);
const undoOnce = (): string | null => {
	let key: string | null = null;
	isDone = undo(state, (transaction) => {
		key = press(transaction);
	});
	return key;
};
const deleteLetter = () => {
	const { head } = state.selection;
	return press(state.tr.delete(head - 1, head));
};
const moveCaret = (offset: number) => {
	state = selectText(state, ["a", offset]);
};

beforeEach(() => {
	state = selectText(createPageState([paragraphOf("bullet", "a", "word")]), [
		"a",
		4,
	]);
	keys = createUndoStepKeys();
	time = 1000;
});

describe("createUndoStepKeys", () => {
	it("gives letters typed one after the other one key, that one undo takes back", () => {
		const { doc } = state;
		const key = type();
		expect(key).not.toBeNull();
		expect(type()).toBe(key);
		expect(undoOnce()).toBeNull();
		expect(isDone).toBe(true);
		expect(state.doc.eq(doc)).toBe(true);
	});

	it("gives another after a pause, and after the caret went elsewhere", () => {
		const key = type();
		const secondKey = type(1500);
		moveCaret(0);
		const thirdKey = type();
		expect(new Set([key, secondKey, thirdKey, null]).size).toBe(4);
	});

	it("keeps it over a new paragraph and a letter deleted", () => {
		const { doc } = state;
		const key = type();
		expect([enter(), type(), deleteLetter(), type()]).toEqual([
			key,
			key,
			key,
			key,
		]);
		undoOnce();
		expect(state.doc.eq(doc)).toBe(true);
	});

	it("keeps it over a paragraph joined back", () => {
		state = selectText(createPageState([paragraphOf("body", "a", "word")]), [
			"a",
			4,
		]);
		const key = type();
		expect([
			enter(),
			press(createBackspaceTransaction(state)!),
			type(),
		]).toEqual([key, key, key]);
	});

	it("gives none to what is a step by itself, and a new one behind it", () => {
		const key = type();
		expect(paste()).toBeNull();
		const secondKey = type();
		expect(secondKey).not.toBeNull();
		expect(secondKey).not.toBe(key);

		moveCaret(0);
		expect(press(createBackspaceTransaction(state)!)).toBeNull();
		expect([key, secondKey, null]).not.toContain(type());
	});

	it("lets one undo take back a step by itself, and neither what was typed before nor behind", () => {
		type();
		const { doc: typedDoc } = state;
		paste();
		const { doc: pastedDoc } = state;
		type();
		undoOnce();
		expect(state.doc.eq(pastedDoc)).toBe(true);
		undoOnce();
		expect(state.doc.eq(typedDoc)).toBe(true);
	});

	it("starts another after an undo, whose own is none", () => {
		const key = type();
		expect(undoOnce()).toBeNull();
		const secondKey = type();
		expect(secondKey).not.toBeNull();
		expect(secondKey).not.toBe(key);
	});

	it("starts another in a state made anew, at whatever depth", () => {
		const firstState = state;
		const key = type();
		state = firstState;
		keys.forget();
		expect(type()).not.toBe(key);
	});

	it("never gives a key twice past the history's limit", () => {
		const seen = Array.from({ length: 600 }, () => type(1500));
		expect(new Set(seen).size).toBe(600);
	});
});
