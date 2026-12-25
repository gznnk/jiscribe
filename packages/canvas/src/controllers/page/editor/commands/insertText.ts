import type { Mark, Node } from "prosemirror-model";
import { Fragment, Slice } from "prosemirror-model";
import type { EditorState, Transaction } from "prosemirror-state";
import { NodeSelection, TextSelection } from "prosemirror-state";
import { ReplaceStep } from "prosemirror-transform";

import { deleteSelectedText } from "./deleteSelectedText";
import { readReplacingMarks } from "./readReplacingMarks";
import { pageSchema } from "../pageSchema";
import { markOwnStep } from "../pageTransactions";

/** Types characters in place of the selection, across however many paragraphs it runs. */
export const createTypedTextTransaction = (
	state: EditorState,
	text: string,
): Transaction => {
	const marks = readReplacingMarks(state);
	const transaction = deleteSelectedText(state.tr);
	const { $from, from } = transaction.selection;
	return transaction
		.replaceWith(
			from,
			from,
			pageSchema.text(text, $from.parent.type.allowedMarks(marks)),
		)
		.scrollIntoView();
};

/**
 * One of many paragraphs. With its id from the start: createParagraphRepairPlugin would
 * give each its own by a step, which take quadratic time together.
 */
const createBody = (line: string, marks: readonly Mark[]): Node =>
	pageSchema.nodes.paragraph.create(
		{ id: crypto.randomUUID() },
		pageSchema.text(line, marks),
	);

/** The lines of a text there is something on, each to be a paragraph; a lone line as it is. */
const splitIntoParagraphs = (text: string): string[] => {
	const lines = text.split(/\r\n?|\n/);
	return lines.length === 1
		? lines.filter((line) => line !== "")
		: lines.filter((line) => line.trim() !== "");
};

/**
 * Puts text from outside in place of the selection, a paragraph for each of its lines.
 * The first goes on in the paragraph of the caret and what stood behind the caret goes on
 * after the last. In code it is one run of text; with a block selected it goes in below
 * the block, which stays.
 *
 * @param text - Plain text, no part of which is taken for a mark of formatting
 * @returns The change, a step of its own; null when there is nothing to put in, for the
 *   page and what is selected on it to stay as they are
 */
export const createInsertedTextTransaction = (
	state: EditorState,
	text: string,
): Transaction | null => {
	if (text === "") {
		return null;
	}
	const lines = splitIntoParagraphs(text);
	const transaction = markOwnStep(state.tr);
	const { selection } = state;
	if (selection instanceof NodeSelection) {
		if (lines.length === 0) {
			return null;
		}
		transaction.insert(
			selection.to,
			lines.map((line) => createBody(line, [])),
		);
		const insertedSize = lines.reduce(
			(size, { length }) => size + length + 2,
			0,
		);
		return transaction
			.setSelection(
				TextSelection.create(transaction.doc, selection.to + insertedSize - 1),
			)
			.scrollIntoView();
	}
	const marks = readReplacingMarks(state);
	deleteSelectedText(transaction);
	const { from, $from } = transaction.selection;
	if ($from.parent.type === pageSchema.nodes.codeBlock) {
		return transaction
			.insertText(text.replace(/\r\n?/g, "\n"), from)
			.scrollIntoView();
	}
	if (lines.length === 0) {
		return null;
	}
	if (lines.length === 1) {
		return transaction
			.replaceWith(from, from, pageSchema.text(lines[0], marks))
			.scrollIntoView();
	}
	const paragraphs = Fragment.from(
		lines.map((line) => createBody(line, marks)),
	);
	transaction.step(new ReplaceStep(from, from, new Slice(paragraphs, 1, 1)));
	return transaction
		.setSelection(
			TextSelection.create(transaction.doc, from + paragraphs.size - 2),
		)
		.scrollIntoView();
};
