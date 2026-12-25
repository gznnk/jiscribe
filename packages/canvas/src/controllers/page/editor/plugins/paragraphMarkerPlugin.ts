import type { ParagraphDoc } from "@jiscribe/doc";
import { calcParagraphMarkers } from "@jiscribe/doc";
import type { Node } from "prosemirror-model";
import { Plugin } from "prosemirror-state";
import { Decoration, DecorationSet } from "prosemirror-view";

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

const createMarkerDecorations = (pageNode: Node): DecorationSet => {
	const markers = calcParagraphMarkers(
		pageNode.children.map(readMarkedBlock),
		pageNode.attrs.headingNumbers,
	);
	const decorations: Decoration[] = [];
	pageNode.forEach((block, position, index) => {
		const marker = markers[index];
		if (marker !== null) {
			decorations.push(
				Decoration.node(position, position + block.nodeSize, {
					[MARKER_ATTRIBUTE]: marker,
				}),
			);
		}
	});
	return DecorationSet.create(pageNode, decorations);
};

/** Writes each block's mark or number onto its element (MARKER_ATTRIBUTE), where no text of the page is. */
export const paragraphMarkerPlugin: Plugin<DecorationSet> = new Plugin({
	state: {
		init: (_config, { doc }) => createMarkerDecorations(doc),
		apply: (transaction, decorations) =>
			transaction.docChanged
				? createMarkerDecorations(transaction.doc)
				: decorations,
	},
	props: {
		decorations: (state) => paragraphMarkerPlugin.getState(state),
	},
});
