/**
 * The attributes a page's blocks carry in the DOM: what draws them (PageScreenStyled)
 * tells them apart by these, and so does what reads them back (pageSchema). Not the
 * canvas's `data-kind`, which its gestures take for something a press is routed by.
 */

/** A paragraph's `kind`, on every paragraph. */
export const PARAGRAPH_KIND_ATTRIBUTE = "data-paragraph-kind";

/** How deep a list item sits, its `listLevel`; on list items alone. */
export const LIST_LEVEL_ATTRIBUTE = "data-list-level";

/**
 * What stands before a block, from calcParagraphMarkers; on the blocks that have one.
 * CSS draws it, so it is no text of the page's: nothing selects or copies it.
 */
export const MARKER_ATTRIBUTE = "data-marker";

/** The `type` of a block the page does not know, which is all that is shown of it. */
export const UNKNOWN_TYPE_ATTRIBUTE = "data-unknown-type";

/** On a block a program selected (`CanvasHandle.selection.select`), for as long as it is. */
export const SELECTED_ATTRIBUTE = "data-selected";
