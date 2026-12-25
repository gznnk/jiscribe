import type { Node } from "prosemirror-model";
import { DOMSerializer } from "prosemirror-model";
import type { NodeView } from "prosemirror-view";

import { MARKER_ATTRIBUTE, SELECTED_ATTRIBUTE } from "../pageDomAttributes";

/** What the schema draws a block with text as: the tag, its attributes, null ones left out, and the place of the text. */
type ElementSpec = [
	tagName: string,
	attributes: Record<string, string | number | null>,
	contentHole: 0,
];

/** What the page writes onto the element of a block, aside from ProseMirror. */
const WRITTEN_ATTRIBUTES: ReadonlySet<string | null> = new Set([
	MARKER_ATTRIBUTE,
	SELECTED_ATTRIBUTE,
]);

/**
 * Draws a paragraph or a block of code as the schema does. It takes a view of its own to
 * have ProseMirror pass over what the page writes on the element, which it would else read
 * the block back for and draw it anew; a block without text it passes over by itself.
 *
 * The element is kept for as long as the tag is the same, thousands of blocks being made
 * another kind at once; and when the block is given its first id: the first word composed on
 * an empty page does so, and a new element would end the composition.
 */
export const createTextBlockView = (block: Node): NodeView => {
	const readSpec = (node: Node): ElementSpec =>
		node.type.spec.toDOM!(node) as ElementSpec;
	let shownAttrs = block.attrs;
	const firstSpec = readSpec(block);
	const [shownTagName] = firstSpec;
	const { dom, contentDOM } = DOMSerializer.renderSpec(document, firstSpec);
	const element = dom as HTMLElement;
	return {
		dom,
		contentDOM,
		// Given no block of another type.
		update: (node) => {
			const [tagName, attributes] = readSpec(node);
			if (
				tagName !== shownTagName ||
				(shownAttrs.id !== null && node.attrs.id !== shownAttrs.id)
			) {
				return false;
			}
			shownAttrs = node.attrs;
			for (const [name, value] of Object.entries(attributes)) {
				if (value === null) {
					element.removeAttribute(name);
				} else if (element.getAttribute(name) !== String(value)) {
					element.setAttribute(name, String(value));
				}
			}
			return true;
		},
		ignoreMutation: (mutation) =>
			mutation.type === "attributes" &&
			WRITTEN_ATTRIBUTES.has(mutation.attributeName),
	};
};
