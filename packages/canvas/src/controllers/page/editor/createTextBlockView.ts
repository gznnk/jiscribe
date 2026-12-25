import type { Node } from "prosemirror-model";
import { DOMSerializer } from "prosemirror-model";
import type { NodeView } from "prosemirror-view";

import { MARKER_ATTRIBUTE, SELECTED_ATTRIBUTE } from "../pageDomAttributes";

/** What the page writes onto the element of a block, aside from ProseMirror. */
const WRITTEN_ATTRIBUTES: ReadonlySet<string | null> = new Set([
	MARKER_ATTRIBUTE,
	SELECTED_ATTRIBUTE,
]);

/**
 * Draws a paragraph or a block of code as the schema does. It takes a view of its own to
 * have ProseMirror pass over what the page writes on the element, which it would else read
 * the block back for and draw it anew; a block without text it passes over by itself. The
 * element is kept when the block is given its first id: the first word composed on an
 * empty page does so, and a new element would end the composition.
 */
export const createTextBlockView = (block: Node): NodeView => {
	let shownAttrs = block.attrs;
	return {
		// Code has neither a kind nor a level, and is given no block of another type.
		update: ({ attrs }) => {
			if (
				attrs.kind !== shownAttrs.kind ||
				attrs.listLevel !== shownAttrs.listLevel ||
				(shownAttrs.id !== null && attrs.id !== shownAttrs.id)
			) {
				return false;
			}
			shownAttrs = attrs;
			return true;
		},
		...DOMSerializer.renderSpec(document, block.type.spec.toDOM!(block)),
		ignoreMutation: (mutation) =>
			mutation.type === "attributes" &&
			WRITTEN_ATTRIBUTES.has(mutation.attributeName),
	};
};
