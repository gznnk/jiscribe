// Applies the operations whose answer on a page document has to be another than on
// a canvas: its paragraphs run down the page in order, with no coordinates, groups
// or connectors. docOps does the work in both; only the sentences are the page's.

import {
	type CanvasDoc,
	type DocOps,
	isListParagraphKind,
	type ObjectDoc,
	type ObjectSummary,
	type PageDoc,
	type ParagraphDoc,
	ParagraphFeatures,
	readPage,
} from "@jiscribe/doc";

import type { AiDocOp, AiZOrderPlacement } from "../canvasOps";
import { quoteIds } from "../resultText";
import { describeSummaries } from "./describeSummaries";

const NO_COORDINATES = "a page document has no coordinates";
const NO_CONNECTORS = "a page document has no connectors";

/** The reorderObjects placement, in the wording a result sentence uses for a page, whose first block is the one at the back */
const PAGE_PLACEMENT_PHRASES: Record<AiZOrderPlacement, string> = {
	front: "to the end of the page",
	back: "to the top of the page",
	forward: "one place down the page",
	backward: "one place up the page",
};

/** The note a summary list carries when some blocks are of a type this build does not know; empty otherwise */
const unknownBlockNote = (summaries: readonly ObjectSummary[]): string => {
	const unknownCount = summaries.filter(
		(summary) => summary.unknownType === true,
	).length;
	return unknownCount === 0
		? ""
		: ` (${unknownCount} of them flagged unknownType: a type this build does not know, kept in the file as written; deleting and reordering reach it, its text and properties are out of reach)`;
};

/** What reorder_objects would do to a block, read off where it stands */
const pagePlaceNote = (index: number, total: number): string => {
	if (total === 1) {
		return "it is the only one, so reorder_objects would change nothing";
	}
	if (index === 0) {
		return 'it is already the first, so reorder_objects "back" would change nothing';
	}
	if (index === total - 1) {
		return 'it is already the last, so reorder_objects "front" would change nothing';
	}
	return 'reorder_objects "back" would make it the first, "front" the last';
};

/**
 * Applies a read whose answer is worded for a page document. An id the document does not
 * hold throws DocOperationError, as it does in applyDocRead.
 *
 * @returns The result text; null for a document that is no page, and for an operation the
 *   canvas's sentence holds for on a page too, or that is no read
 */
export const applyPageRead = (
	op: AiDocOp,
	doc: CanvasDoc,
	docOps: DocOps,
): string | null => {
	const page = readPage(doc);
	if (page === null) {
		return null;
	}
	const restAdvice = `Find a paragraph by its text with find_objects, or read the page whole with get_object on "${page.id}".`;
	switch (op.kind) {
		case "listObjects": {
			const summaries = docOps.listObjects(doc);
			return `${summaries.length} object(s), the page first and then what it holds from top to bottom${unknownBlockNote(summaries)}:\n${describeSummaries(summaries, restAdvice)}`;
		}
		case "findObjects": {
			const { kind: _kind, ...filter } = op;
			const summaries = docOps.findObjects(doc, filter);
			if (summaries.length > 0) {
				return `${summaries.length} match(es), from top to bottom${unknownBlockNote(summaries)}:\n${describeSummaries(summaries, restAdvice)}`;
			}
			return op.within === undefined
				? `no object matches: the page document holds ${docOps.listObjects(doc).length} object(s), the page included, and every condition you gave has to hold at once, so drop one of them or widen it`
				: `no object matches: ${NO_COORDINATES}, so none of its paragraphs lies within a rect; search by text or type instead`;
		}
		case "getObjectBounds":
			docOps.getObjectBounds(doc, op.id);
			return `"${op.id}" has no box to measure: ${NO_COORDINATES} (get_z_order tells where a paragraph stands on the page)`;
		case "getCombinedBounds":
			docOps.getCombinedBounds(doc, op.ids, op.canvasId);
			return `there is nothing to measure: ${NO_COORDINATES}`;
		case "getZOrder": {
			const { index, total } = docOps.getZOrder(doc, op.id);
			return op.id === page.id
				? `"${op.id}" is the page itself, which stands in no order; ask about one of its paragraphs instead`
				: `"${op.id}" stands at index ${index} of the ${total} block(s) of the page, counting from the top; ${pagePlaceNote(index, total)}`;
		}
		case "getParentGroup":
			docOps.getParentGroup(doc, op.id);
			return op.id === page.id
				? `"${op.id}" sits in no group: it is the page itself`
				: `"${op.id}" sits in no group: the page holds it directly`;
		case "getConnectors":
			docOps.getConnectors(doc, op.id);
			return `no connector has an end on "${op.id}": ${NO_CONNECTORS}`;
		case "getConnectedObjects":
			docOps.getConnectedObjects(doc, op.id);
			return `"${op.id}" reaches no other object: ${NO_CONNECTORS}`;
		default:
			return null;
	}
};

/** Restacks the blocks of a page and says where they went, or that they stood there already */
const reorderBlocks = (
	op: Extract<AiDocOp, { kind: "reorderObjects" }>,
	page: PageDoc,
	draftDoc: CanvasDoc,
	docOps: DocOps,
): string => {
	const blockIdsBefore = page.children.map(({ id }) => id);
	docOps.reorderObjects(draftDoc, op.ids, op.placement);
	const opIds = new Set(op.ids);
	const namedBlockIds = blockIdsBefore.filter((id) => opIds.has(id));
	if (namedBlockIds.length === 0) {
		return `nothing moved: "${page.id}" is the page itself, which stands in no order; name its paragraphs instead`;
	}
	if (page.children.every(({ id }, index) => id === blockIdsBefore[index])) {
		const pageEnd =
			op.placement === "front" || op.placement === "forward"
				? "ends"
				: "starts";
		return `nothing moved: the page already ${pageEnd} with ${quoteIds(namedBlockIds)}`;
	}
	return `moved ${quoteIds(namedBlockIds)} ${PAGE_PLACEMENT_PHRASES[op.placement]}`;
};

/**
 * Applies a change whose result is worded for a page document. On failure it throws
 * DocOperationError, as applyDocChange does.
 *
 * @returns The result text; null for a document that is no page, and for an operation the
 *   canvas's sentence holds for on a page too
 */
export const applyPageChange = (
	op: AiDocOp,
	draftDoc: CanvasDoc,
	docOps: DocOps,
): string | null => {
	const page = readPage(draftDoc);
	if (page === null) {
		return null;
	}
	switch (op.kind) {
		case "reorderObjects":
			return reorderBlocks(op, page, draftDoc, docOps);
		case "setStyle":
			docOps.setStyle(draftDoc, op.ids, op.style);
			return "nothing styled: a paragraph takes its look from its kind, which set_extra_props changes; set_text_styles styles part of its text, and set_background colors the paper";
		case "setBackground":
			docOps.setBackground(draftDoc, op.color, op.canvasId);
			return op.color === null
				? "cleared the color of the paper, so it follows the viewer's theme again"
				: `painted the paper ${op.color}`;
		default:
			return null;
	}
};

/**
 * What a set_extra_props call did to a paragraph's `listLevel` beyond the names it lists
 * as written: dropped it with the new kind, or wrote it where nothing reads it. Empty for
 * a list item, and for an object that is no paragraph.
 *
 * @param object - The object as the call left it
 * @param hadListLevel - Whether it carried one before the call, or the call gave it one
 */
export const listLevelNote = (
	object: Readonly<ObjectDoc>,
	hadListLevel: boolean,
): string => {
	if (object.type !== ParagraphFeatures.type || !hadListLevel) {
		return "";
	}
	const { kind = "body", listLevel } = object as Readonly<ParagraphDoc>;
	if (isListParagraphKind(kind)) {
		return "";
	}
	return listLevel === undefined
		? '; listLevel went with that: only a paragraph of kind "bullet" or "numbered" has one'
		: '; listLevel shows only once its kind is "bullet" or "numbered"';
};
