import type { ParagraphDoc } from "@jiscribe/doc";
import { calcParagraphMarkers } from "@jiscribe/doc";
import type { Node } from "prosemirror-model";
import { DOMSerializer } from "prosemirror-model";
import { Plugin } from "prosemirror-state";
import type { EditorView, NodeView } from "prosemirror-view";

import { MARKER_ATTRIBUTE } from "../../pageDomAttributes";
import { pageSchema } from "../pageSchema";

/** What a block's marker is counted by; null for one of a type the page does not know. */
const readMarkedBlock = ({
	type,
	attrs,
}: Node): Pick<ParagraphDoc, "kind" | "listLevel"> | null => {
	if (type === pageSchema.nodes.unknownBlock) {
		return null;
	}
	return type === pageSchema.nodes.codeBlock
		? { kind: "code" }
		: { kind: attrs.kind, listLevel: attrs.listLevel };
};

/** Writes the markers onto the elements where they differ from what is there. */
const writeMarkers = ({ dom, state }: EditorView): void => {
	const markers = calcParagraphMarkers(
		state.doc.children.map(readMarkedBlock),
		state.doc.attrs.headingNumbers,
	);
	// The page draws one element per block and nothing between them.
	let element = dom.firstElementChild;
	for (const marker of markers) {
		if (element === null) {
			return;
		}
		if (element.getAttribute(MARKER_ATTRIBUTE) !== marker) {
			if (marker === null) {
				element.removeAttribute(MARKER_ATTRIBUTE);
			} else {
				element.setAttribute(MARKER_ATTRIBUTE, marker);
			}
		}
		element = element.nextElementSibling;
	}
};

/**
 * Draws a paragraph as the schema does. It takes a view of its own to have ProseMirror
 * pass over the marker written on it, which it would else read the paragraph back for and
 * draw it anew. It keeps its element when it is given its first id: the first word
 * composed on an empty page does so, and a new element would end the composition.
 */
const createParagraphView = (paragraph: Node): NodeView => {
	let shownAttrs = paragraph.attrs;
	return {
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
		...DOMSerializer.renderSpec(
			document,
			pageSchema.nodes.paragraph.spec.toDOM!(paragraph),
		),
		ignoreMutation: (mutation) =>
			mutation.type === "attributes" &&
			mutation.attributeName === MARKER_ATTRIBUTE,
	};
};

/**
 * Makes the plugin that writes each block's mark or number onto its element
 * (MARKER_ATTRIBUTE), where no text of the page is. Not by decorations: a change of one
 * paragraph can change the number of every one after it, and ProseMirror takes quadratic
 * time over a decoration on each block. One plugin serves one view.
 */
export const createParagraphMarkerPlugin = (): Plugin => {
	// An element can be made anew with the page unchanged, as after something other than
	// ProseMirror wrote on it.
	let hasNewElement = false;
	const updateMarkers = (view: EditorView): void => {
		writeMarkers(view);
		hasNewElement = false;
	};
	return new Plugin({
		props: {
			nodeViews: {
				paragraph: (paragraph) => {
					hasNewElement = true;
					return createParagraphView(paragraph);
				},
			},
		},
		view: (createdView) => {
			updateMarkers(createdView);
			return {
				update: (view, previousState) => {
					if (hasNewElement || view.state.doc !== previousState.doc) {
						updateMarkers(view);
					}
				},
			};
		},
	});
};
