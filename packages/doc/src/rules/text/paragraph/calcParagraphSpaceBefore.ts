import { PARAGRAPH_LOOKS } from "./paragraphLooks";
import type { ParagraphKind } from "../../../model/objects/primitives/ParagraphDoc";
import { isListParagraphKind } from "../../../model/objects/primitives/ParagraphDoc";

/** The kinds that head what comes under them, the document's title among them. */
const HEADING_KINDS: ReadonlySet<ParagraphKind> = new Set<ParagraphKind>([
	"title",
	"heading1",
	"heading2",
	"heading3",
]);

/** Space above a list item right under another one, whatever the kind and level of either. */
const LIST_ITEM_GAP = 4;

/** Space above a paragraph that is no heading itself, right under a heading. */
const UNDER_HEADING_GAP = 8;

/** The least space above a paragraph right under a block of code, whose box is drawn around its text. */
const UNDER_CODE_MIN_GAP = 16;

/**
 * Space in px above a paragraph: the one its kind has (`PARAGRAPH_LOOKS`), but for
 * what follows a list item, a heading or a block of code closer or further off.
 * The first paragraph of a page has it too.
 *
 * @param previousKind - Kind of the block right above, or null where nothing the
 *   exceptions know is there: at the top of the page, and under a block of an
 *   unknown type
 * @param kind - Kind of the paragraph the space is above; an omitted one is
 *   `DEFAULT_PARAGRAPH_KIND`, for the caller to fill in
 */
export const calcParagraphSpaceBefore = (
	previousKind: ParagraphKind | null,
	kind: ParagraphKind,
): number => {
	const { spaceBefore } = PARAGRAPH_LOOKS[kind];
	if (previousKind === null) {
		return spaceBefore;
	}
	if (isListParagraphKind(previousKind) && isListParagraphKind(kind)) {
		return LIST_ITEM_GAP;
	}
	if (HEADING_KINDS.has(previousKind) && !HEADING_KINDS.has(kind)) {
		return UNDER_HEADING_GAP;
	}
	return previousKind === "code"
		? Math.max(spaceBefore, UNDER_CODE_MIN_GAP)
		: spaceBefore;
};
