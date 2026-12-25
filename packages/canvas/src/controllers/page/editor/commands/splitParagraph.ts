import type { ParagraphKind } from "@jiscribe/doc";
import { DEFAULT_PARAGRAPH_KIND, isListParagraphKind } from "@jiscribe/doc";
import type { Attrs } from "prosemirror-model";
import type { EditorState, Transaction } from "prosemirror-state";
import { NodeSelection, TextSelection } from "prosemirror-state";

import { deleteSelectedText } from "./deleteSelectedText";
import { readReplacingMarks } from "./readReplacingMarks";
import { convertBlockContent } from "../convertBlockContent";
import { pageSchema } from "../pageSchema";
import { markOwnStep } from "../pageTransactions";

const { paragraph, codeBlock, hardBreak } = pageSchema.nodes;

/** The kinds a paragraph written after one is no longer of. */
const HEADING_KINDS: ReadonlySet<ParagraphKind> = new Set<ParagraphKind>([
	"title",
	"heading1",
	"heading2",
	"heading3",
]);

/** The attributes of the empty paragraph Enter makes beside one: no id yet, and no `meta`. */
const createSiblingAttrs = ({ kind, listLevel }: Attrs): Attrs =>
	HEADING_KINDS.has(kind) ? {} : { kind, listLevel };

/** Puts an empty paragraph of text at a place between two blocks, and the caret in it. */
const insertBody = (
	transaction: Transaction,
	position: number,
): Transaction => {
	transaction.insert(position, paragraph.create());
	return transaction.setSelection(
		TextSelection.create(transaction.doc, position + 1),
	);
};

/**
 * Makes the paragraph of the caret a step plainer: a list item one level up, the
 * outermost and any other kind running text, code as well.
 *
 * @returns The change, a step of its own; null for running text
 */
export const createPlainerKindTransaction = (
	state: EditorState,
): Transaction | null => {
	const { $from } = state.selection;
	const { type, attrs } = $from.parent;
	const { id, meta, kind, listLevel } = attrs;
	const transaction = markOwnStep(state.tr);
	const position = $from.before();
	if (type === codeBlock) {
		transaction.replaceWith(
			position,
			$from.after(),
			paragraph.create(
				{ id, meta },
				convertBlockContent($from.parent, paragraph),
			),
		);
		// The same length, so that the caret keeps its place.
		return transaction.setSelection(
			TextSelection.create(transaction.doc, $from.pos),
		);
	}
	if (isListParagraphKind(kind) && listLevel > 0) {
		return transaction.setNodeAttribute(position, "listLevel", listLevel - 1);
	}
	if (kind === DEFAULT_PARAGRAPH_KIND) {
		return null;
	}
	return transaction.setNodeMarkup(position, null, { id, meta });
};

/** Goes from code to an empty paragraph under it; null for a caret in no code. */
export const createLeaveCodeTransaction = (
	state: EditorState,
): Transaction | null => {
	const { $head } = state.selection;
	return $head.parent.type === codeBlock
		? insertBody(state.tr, $head.after()).scrollIntoView()
		: null;
};

/** Enter in code: a line, or out of the code from an empty last one. */
const createCodeEnterTransaction = (
	state: EditorState,
	transaction: Transaction,
): Transaction | null => {
	const { empty } = state.selection;
	const { from, $from } = transaction.selection;
	const { textContent } = $from.parent;
	if (!empty || $from.parentOffset < textContent.length) {
		return transaction.insertText("\n", from);
	}
	if (textContent === "") {
		return createPlainerKindTransaction(state);
	}
	return textContent.endsWith("\n")
		? insertBody(transaction.delete(from - 1, from), $from.after() - 1)
		: transaction.insertText("\n", from);
};

/**
 * What Enter does: a paragraph is split at the caret, and an empty one of a kind of its
 * own made plainer instead (createPlainerKindTransaction). The part in front keeps the id
 * and the `meta`, but where nothing is in front, the text does.
 *
 * @returns The change; never null, there being something Enter does everywhere
 */
export const createEnterTransaction = (state: EditorState): Transaction => {
	const { selection } = state;
	if (selection instanceof NodeSelection) {
		return insertBody(markOwnStep(state.tr), selection.to).scrollIntoView();
	}
	const transaction = deleteSelectedText(state.tr);
	const { from, $from } = transaction.selection;
	const { type, attrs, content } = $from.parent;
	if (type === codeBlock) {
		return createCodeEnterTransaction(state, transaction)!.scrollIntoView();
	}
	if (selection.empty && content.size === 0) {
		const plainerTransaction = createPlainerKindTransaction(state);
		if (plainerTransaction !== null) {
			return plainerTransaction.scrollIntoView();
		}
	}
	const siblingAttrs = createSiblingAttrs(attrs);
	if ($from.parentOffset === 0 && content.size > 0) {
		return transaction
			.insert($from.before(), paragraph.create(siblingAttrs))
			.scrollIntoView();
	}
	const isAtEnd = $from.parentOffset === content.size;
	return transaction
		.split(from, 1, [
			{
				type: paragraph,
				attrs: isAtEnd
					? siblingAttrs
					: { kind: attrs.kind, listLevel: attrs.listLevel },
			},
		])
		.scrollIntoView();
};

/** Puts a line break in the paragraph; null with a block selected, which has no text. */
export const createLineBreakTransaction = (
	state: EditorState,
): Transaction | null => {
	if (state.selection instanceof NodeSelection) {
		return null;
	}
	const marks = readReplacingMarks(state);
	const transaction = deleteSelectedText(state.tr);
	const { from, $from } = transaction.selection;
	if ($from.parent.type === codeBlock) {
		return transaction.insertText("\n", from).scrollIntoView();
	}
	return transaction
		.replaceWith(from, from, hardBreak.create(null, null, marks))
		.scrollIntoView();
};
