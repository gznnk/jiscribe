import type { ParagraphKind } from "../../../model/objects/primitives/ParagraphDoc";

/**
 * How the text of one kind of paragraph is set. Lengths are in px at a zoom of 1.
 * What is drawn around the text (the line beside a quote, the box of a block of
 * code), the colors and the font are the drawing side's.
 */
export type ParagraphLook = {
	/** Font size of all of the text, which no run changes. */
	fontSize: number;
	/** Whether the text is bold where its runs say nothing of the weight. */
	isBold: boolean;
	/** Space above the paragraph; what it follows may change it (calcParagraphSpaceBefore). */
	spaceBefore: number;
	/** How far the text stands in from the left edge, for a list item at level 0: its marker stands in the room this leaves. */
	indent: number;
	/** What each level of `listLevel` adds to `indent`; 0 for a kind whose level nothing reads. */
	indentPerLevel: number;
};

/** A kind set the way running text is; the others differ from it. */
const BODY_LOOK: ParagraphLook = {
	fontSize: 16,
	isBold: false,
	spaceBefore: 10,
	indent: 0,
	indentPerLevel: 0,
};

/** Both kinds of list item, each level taking as much room as the first. */
const LIST_ITEM_LOOK: ParagraphLook = {
	...BODY_LOOK,
	indent: 26,
	indentPerLevel: 26,
};

/** How each kind of paragraph is set. */
export const PARAGRAPH_LOOKS: Readonly<
	Record<ParagraphKind, Readonly<ParagraphLook>>
> = {
	title: { ...BODY_LOOK, fontSize: 28, isBold: true, spaceBefore: 8 },
	heading1: { ...BODY_LOOK, fontSize: 22, isBold: true, spaceBefore: 30 },
	heading2: { ...BODY_LOOK, fontSize: 18, isBold: true, spaceBefore: 22 },
	heading3: { ...BODY_LOOK, isBold: true, spaceBefore: 16 },
	body: BODY_LOOK,
	bullet: LIST_ITEM_LOOK,
	numbered: LIST_ITEM_LOOK,
	quote: { ...BODY_LOOK, indent: 20 },
	code: { ...BODY_LOOK, fontSize: 14, spaceBefore: 16 },
};
