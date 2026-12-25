import type { EditorState, Transaction } from "prosemirror-state";
import { NodeSelection } from "prosemirror-state";

import { deleteSelectedText } from "./deleteSelectedText";
import { createInsertedBlocksTransaction } from "./insertBlocks";
import { readReplacingMarks } from "./readReplacingMarks";
import { pageSchema } from "../pageSchema";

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

/** The lines of a text there is something on, each to be a paragraph; a lone line as it is. */
const splitIntoLines = (text: string): string[] => {
	const lines = text.split(/\r\n?|\n/);
	return lines.length === 1
		? lines.filter((line) => line !== "")
		: lines.filter((line) => line.trim() !== "");
};

/**
 * Puts text from outside in place of the selection, a paragraph for each of its lines, in
 * the format of what it replaces (createInsertedBlocksTransaction). In code it goes in as
 * it is.
 *
 * @param text - Plain text, no part of which is taken for a mark of formatting
 * @returns The change, a step of its own; null when there is nothing to put in, for the
 *   page and what is selected on it to stay as they are
 */
export const createInsertedTextTransaction = (
	state: EditorState,
	text: string,
): Transaction | null => {
	const marks =
		state.selection instanceof NodeSelection ? [] : readReplacingMarks(state);
	return createInsertedBlocksTransaction(
		state,
		splitIntoLines(text).map((line) =>
			pageSchema.nodes.paragraph.create(null, pageSchema.text(line, marks)),
		),
		text.replace(/\r\n?/g, "\n"),
	);
};
