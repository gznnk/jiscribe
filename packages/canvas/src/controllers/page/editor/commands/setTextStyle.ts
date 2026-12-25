import type { Node } from "prosemirror-model";
import { Fragment, Mark } from "prosemirror-model";
import type { EditorState, Transaction } from "prosemirror-state";

import type { SelectedBlock } from "./createBlocksTransaction";
import { createBlocksTransaction } from "./createBlocksTransaction";
import type { StyleIntent } from "../../../style/StyleIntent";
import type { TextFormat } from "../../../style/TextFormat";
import {
	textFormatStyleIntentKind,
	toggleTextFormatIntent,
} from "../../../style/TextFormat";
import { toggleHighlightIntent } from "../../../style/toggleHighlightIntent";
import { pageSchema } from "../pageSchema";
import type { PageTextStyles } from "../pageTextStyles";
import {
	changeStyleMarks,
	isPageStyleIntent,
	readNextLetter,
	readSelectedLetters,
	readTextStyles,
} from "../pageTextStyles";

/** Styles the selected letters of a paragraph, and the line breaks among them with them. */
const styleBlock = (
	{ block, from, to }: SelectedBlock,
	intent: StyleIntent,
): Node => {
	if (block.type !== pageSchema.nodes.paragraph) {
		return block;
	}
	const inlines: Node[] = [];
	let isChanged = false;
	block.forEach((inline, offset) => {
		const start = Math.max(from - offset, 0);
		const end = Math.min(to - offset, inline.nodeSize);
		const marks = changeStyleMarks(
			{ marks: inline.marks, kind: block.attrs.kind },
			intent,
		);
		if (start >= end || Mark.sameSet(marks, inline.marks)) {
			inlines.push(inline);
			return;
		}
		isChanged = true;
		if (!inline.isText) {
			inlines.push(inline.mark(marks));
			return;
		}
		if (start > 0) {
			inlines.push(inline.cut(0, start));
		}
		inlines.push(inline.cut(start, end).mark(marks));
		if (end < inline.nodeSize) {
			inlines.push(inline.cut(end));
		}
	});
	return isChanged ? block.copy(Fragment.from(inlines)) : block;
};

/**
 * Puts a style on the selected letters, those in code left alone. With a caret it is for
 * what is typed next, which changes no document; a link is for letters alone.
 *
 * @param intent - What a menu of a canvas raises. A style the text of a page does not take
 *   (isPageStyleIntent) does nothing
 * @returns The change, one of the document a step of its own; null where there is nothing
 *   to change
 */
export const createStyleTransaction = (
	state: EditorState,
	intent: StyleIntent,
): Transaction | null => {
	if (!isPageStyleIntent(intent)) {
		return null;
	}
	if (state.selection.empty) {
		const nextLetter = readNextLetter(state);
		return nextLetter === null || intent.kind === "link"
			? null
			: state.tr.setStoredMarks(changeStyleMarks(nextLetter, intent));
	}
	return readSelectedLetters(state).length === 0
		? null
		: createBlocksTransaction(state, (selectedBlock) =>
				styleBlock(selectedBlock, intent),
			);
};

/** What the selected letters say, or for a caret the next one; null where there are none. */
const readStylesToToggle = (state: EditorState): PageTextStyles | null => {
	const nextLetter = readNextLetter(state);
	const letters =
		nextLetter === null ? readSelectedLetters(state) : [nextLetter];
	return letters.length === 0 ? null : readTextStyles(letters);
};

/**
 * Takes a format off where all of what is selected is drawn with it, and else puts it on
 * all of it (createStyleTransaction). A page has no underline.
 */
export const createFormatToggleTransaction = (
	state: EditorState,
	format: TextFormat,
): Transaction | null => {
	const styles = readStylesToToggle(state);
	const styleKind = textFormatStyleIntentKind(format);
	return styles === null || styleKind === "underline"
		? null
		: createStyleTransaction(
				state,
				toggleTextFormatIntent(format, styles[styleKind]),
			);
};

/**
 * Takes the highlight off where all of what is selected has one, and else puts one on all
 * of it (createStyleTransaction).
 *
 * @param lastHighlightColor - The color last picked on the screen; null for none yet
 */
export const createHighlightToggleTransaction = (
	state: EditorState,
	lastHighlightColor: string | null,
): Transaction | null => {
	const styles = readStylesToToggle(state);
	return styles === null
		? null
		: createStyleTransaction(
				state,
				toggleHighlightIntent(styles.highlight, lastHighlightColor),
			);
};
