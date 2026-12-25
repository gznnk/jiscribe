import type { ParagraphKind } from "@jiscribe/doc";
import type { EditorState, Transaction } from "prosemirror-state";
import { TextSelection } from "prosemirror-state";
import { ReplaceStep } from "prosemirror-transform";

import { PARAGRAPH_SYMBOLS } from "../../paragraphSymbols";
import { changeBlockKind } from "../changeBlockKind";
import { markOwnStep } from "../pageTransactions";
import { readBlockKind } from "../readBlockKind";

/** What a symbol is ended by, the space of a Japanese IME among them. */
const SPACES: ReadonlySet<string> = new Set([" ", "\u3000"]);

const SYMBOL_KINDS: ReadonlyMap<string, ParagraphKind> = new Map(
	PARAGRAPH_SYMBOLS.flatMap(({ kind, symbols }) =>
		symbols.map((symbol): [string, ParagraphKind] => [symbol, kind]),
	),
);

/** Whether a change put text in right in front of the caret, as typing does and deleting does not. */
export const isTextPutAtCaret = ({
	steps,
	selection,
}: Transaction): boolean => {
	const lastStep = steps.at(-1);
	return (
		lastStep instanceof ReplaceStep &&
		lastStep.slice.size > 0 &&
		selection.empty &&
		lastStep.from + lastStep.slice.size === selection.from
	);
};

/**
 * Takes a symbol and a space for the kind they stand for (PARAGRAPH_SYMBOLS) where they
 * are all there is in front of the caret. To be asked after text has gone in and been
 * handed over, so that undoing the change gives them back as they were typed.
 *
 * @returns The change, a step of its own; null where no symbol is, in code, and where the
 *   paragraph is of the kind already: the symbol stays as typed
 */
export const createSymbolTransaction = (
	state: EditorState,
): Transaction | null => {
	const { selection } = state;
	const { $from } = selection;
	const block = $from.parent;
	if (!(selection instanceof TextSelection) || !selection.empty) {
		return null;
	}
	const text = block.textBetween(0, $from.parentOffset, null, "\n");
	const kind = SPACES.has(text.slice(-1))
		? SYMBOL_KINDS.get(text.slice(0, -1))
		: undefined;
	const blockKind = readBlockKind(block);
	if (kind === undefined || blockKind === "code" || blockKind === kind) {
		return null;
	}
	const position = $from.before();
	const transaction = markOwnStep(
		state.tr.replaceWith(
			position,
			$from.after(),
			changeBlockKind(block.cut($from.parentOffset), kind),
		),
	);
	return transaction.setSelection(
		TextSelection.create(transaction.doc, position + 1),
	);
};
