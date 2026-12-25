/**
 * What the HTML of a page's clipboard says beyond its tags, for a page to take in again.
 * Any program may write the same attributes, so whatever is read off them is checked
 * (cleanPastedSlice).
 */

/** A paragraph's `kind`, on every one a page wrote. */
export const CLIPBOARD_KIND_ATTRIBUTE = "data-jiscribe-kind";

/** A paragraph's id, which it takes back where the page has none of that id (createInsertedBlocksTransaction). */
export const CLIPBOARD_ID_ATTRIBUTE = "data-jiscribe-id";

/** Which field of a run's style an element stands for. */
export const CLIPBOARD_STYLE_ATTRIBUTE = "data-jiscribe-style";

/** The exact value of that field. */
export const CLIPBOARD_VALUE_ATTRIBUTE = "data-jiscribe-value";

/** On a list item of Word's, "<kind> <level>" (markWordLists). */
export const WORD_LIST_ATTRIBUTE = "data-jiscribe-word-list";
