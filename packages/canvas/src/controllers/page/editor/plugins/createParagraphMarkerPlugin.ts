import type { ParagraphDoc } from "@jiscribe/doc";
import { calcParagraphMarkers } from "@jiscribe/doc";
import type { Node } from "prosemirror-model";
import { Plugin } from "prosemirror-state";
import type { EditorView, NodeView } from "prosemirror-view";

import { MARKER_ATTRIBUTE } from "../../pageDomAttributes";
import { createTextBlockView } from "../createTextBlockView";
import { findChangedRun } from "../findChangedRun";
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

/** Whether a change of the page can have left every block the marker it has. */
const areMarkersKept = (previousPageNode: Node, pageNode: Node): boolean => {
	if (
		previousPageNode.childCount !== pageNode.childCount ||
		previousPageNode.attrs.headingNumbers !== pageNode.attrs.headingNumbers
	) {
		return false;
	}
	const { start, nextEnd } = findChangedRun(previousPageNode, pageNode);
	for (let index = start; index < nextEnd; index++) {
		const previousBlock = previousPageNode.child(index);
		const block = pageNode.child(index);
		if (
			previousBlock.type !== block.type ||
			previousBlock.attrs.kind !== block.attrs.kind ||
			previousBlock.attrs.listLevel !== block.attrs.listLevel
		) {
			return false;
		}
	}
	return true;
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
	const createView = (block: Node): NodeView => {
		hasNewElement = true;
		return createTextBlockView(block);
	};
	return new Plugin({
		props: {
			nodeViews: {
				paragraph: createView,
				codeBlock: createView,
			},
		},
		view: (createdView) => {
			updateMarkers(createdView);
			return {
				update: (view, previousState) => {
					if (
						hasNewElement ||
						!areMarkersKept(previousState.doc, view.state.doc)
					) {
						updateMarkers(view);
					}
				},
			};
		},
	});
};
