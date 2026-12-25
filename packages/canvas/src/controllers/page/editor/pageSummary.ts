import type { CanvasDoc, ParagraphKind } from "@jiscribe/doc";
import { isSameJsonValue } from "@jiscribe/doc";
import { redoDepth, undoDepth } from "prosemirror-history";
import type { EditorState } from "prosemirror-state";

import type { PageTextStyles } from "./pageTextStyles";
import { readSelectedLetters, readTextStyles } from "./pageTextStyles";
import { readBlockKind } from "./readBlockKind";
import type { SelectionValue } from "../../style/SelectionValue";
import { combineSelectionValues } from "../../style/SelectionValue";

/** The letters a menu can style: those selected outside of code. */
export type SelectedText = {
	styles: PageTextStyles;
	/**
	 * Whether they are the ones the link was last asked for (PageEditor.requestLink), while
	 * the field for it is open.
	 */
	isLinkTarget: boolean;
	/** Another number after every change of the page or the selection: the letters may be drawn elsewhere. */
	revision: number;
};

/**
 * What of the page something outside of it is drawn or told by. A field stays the same
 * object for as long as it says the same, and typing plain text changes none.
 */
export type PageSummary = {
	/** The selected blocks, top to bottom (PageEditor.readSelectedIds). */
	selectedIds: readonly string[];
	/** The color of the paper as the page holds it now; null where it holds none. */
	background: string | null;
	/** The kinds of the paragraphs the caret or the selected text is in. */
	paragraphKind: SelectionValue<ParagraphKind>;
	hasHeadingNumbers: boolean;
	/** Whether the page's own history has a step to go to, a composition left aside. */
	canUndo: boolean;
	canRedo: boolean;
	/** Null with a caret, while a word is being composed and while no menu could be shown for it (PageEditor.setTextMenuOffered). */
	selectedText: SelectedText | null;
};

/** What a page says before it is on screen. */
export const createPageSummary = (file: CanvasDoc): PageSummary => ({
	selectedIds: [],
	background: file.background ?? null,
	paragraphKind: { kind: "none" },
	hasHeadingNumbers: false,
	canUndo: false,
	canRedo: false,
	selectedText: null,
});

const readParagraphKind = ({
	doc,
	selection: { from, to },
}: EditorState): SelectionValue<ParagraphKind> => {
	const kinds: ParagraphKind[] = [];
	doc.nodesBetween(from, to, (block) => {
		const kind = readBlockKind(block);
		if (kind !== null) {
			kinds.push(kind);
		}
		return false;
	});
	return combineSelectionValues(kinds);
};

const readSelectedText = (
	state: EditorState,
	{ isLinkTarget, revision }: Pick<SelectedText, "isLinkTarget" | "revision">,
): SelectedText | null => {
	const letters = readSelectedLetters(state);
	return letters.length === 0
		? null
		: { styles: readTextStyles(letters), isLinkTarget, revision };
};

type ReadPageSummaryParams = Pick<PageSummary, "selectedIds"> &
	Pick<SelectedText, "isLinkTarget" | "revision"> & {
		/** Whether the selected text is one to style now. */
		canStyleText: boolean;
	};

/**
 * Reads the summary of a page.
 *
 * @param previousSummary - The one before, whose fields are kept where they say the same;
 *   it is returned itself where all of them do
 */
export const readPageSummary = (
	previousSummary: PageSummary,
	state: EditorState,
	{ selectedIds, canStyleText, isLinkTarget, revision }: ReadPageSummaryParams,
): PageSummary => {
	const { background, headingNumbers } = state.doc.attrs;
	const summary: PageSummary = {
		selectedIds,
		background,
		paragraphKind: readParagraphKind(state),
		hasHeadingNumbers: headingNumbers,
		canUndo: undoDepth(state) > 0,
		canRedo: redoDepth(state) > 0,
		selectedText: canStyleText
			? readSelectedText(state, { isLinkTarget, revision })
			: null,
	};
	const keptFields = Object.entries(previousSummary).filter(([field, value]) =>
		isSameJsonValue(value, summary[field as keyof PageSummary]),
	);
	return keptFields.length === Object.keys(summary).length
		? previousSummary
		: { ...summary, ...Object.fromEntries(keptFields) };
};
