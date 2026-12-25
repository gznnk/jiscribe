import type { BoundingBox } from "@jiscribe/geometry";
import type { Node } from "prosemirror-model";
import type { EditorView } from "prosemirror-view";

/** Where the first and the last line with selected letters are drawn, as far as they are selected, in client px. */
export type SelectedLines = { first: BoundingBox; last: BoundingBox };

/** What is selected of one paragraph's text, as positions on the page. */
type SelectedStretch = { from: number; to: number };

/** Joins the boxes drawn on one line with the first or the last of the stretch. */
const measureLine = (
	view: EditorView,
	{ from, to }: SelectedStretch,
	edge: "first" | "last",
): BoundingBox => {
	const range = document.createRange();
	const start = view.domAtPos(from, 1);
	const end = view.domAtPos(to, -1);
	range.setStart(start.node, start.offset);
	range.setEnd(end.node, end.offset);
	const rects = Array.from(range.getClientRects()).filter(
		({ width }) => width > 0,
	);
	const edgeRect =
		(edge === "first" ? rects[0] : rects.at(-1)) ??
		range.getBoundingClientRect();
	const lineRects = rects.filter(({ top, bottom }) => {
		const middle = (top + bottom) / 2;
		return edgeRect.top <= middle && middle <= edgeRect.bottom;
	});
	return {
		left: Math.min(edgeRect.left, ...lineRects.map(({ left }) => left)),
		top: Math.min(edgeRect.top, ...lineRects.map(({ top }) => top)),
		right: Math.max(edgeRect.right, ...lineRects.map(({ right }) => right)),
		bottom: Math.max(edgeRect.bottom, ...lineRects.map(({ bottom }) => bottom)),
	};
};

/** Measures where the selected letters are drawn; null where none are selected. */
export const measureSelectedLines = (
	view: EditorView,
): SelectedLines | null => {
	const {
		doc,
		selection: { from, to },
	} = view.state;
	const stretches: SelectedStretch[] = [];
	doc.nodesBetween(from, to, (node: Node, position) => {
		if (!node.isTextblock) {
			return false;
		}
		const contentStart = position + 1;
		const stretch = {
			from: Math.max(from, contentStart),
			to: Math.min(to, contentStart + node.content.size),
		};
		if (stretch.from < stretch.to) {
			stretches.push(stretch);
		}
		return false;
	});
	return stretches.length === 0
		? null
		: {
				first: measureLine(view, stretches[0], "first"),
				last: measureLine(view, stretches.at(-1)!, "last"),
			};
};
