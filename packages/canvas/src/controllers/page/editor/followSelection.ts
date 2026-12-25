import type { Node, ResolvedPos } from "prosemirror-model";
import type { EditorState } from "prosemirror-state";
import {
	AllSelection,
	NodeSelection,
	Selection,
	TextSelection,
} from "prosemirror-state";

import { pageSchema } from "./pageSchema";

const HIGH_SURROGATE = /[\uD800-\uDBFF]/;
const LOW_SURROGATE = /[\uDC00-\uDFFF]/;

/** Whether a place in a text is between the two halves of one character. */
const isInsideCharacter = (text: string, offset: number): boolean =>
	HIGH_SURROGATE.test(text.charAt(offset - 1)) &&
	LOW_SURROGATE.test(text.charAt(offset));

/**
 * Finds the place in a changed text that a place in the text before it is now, by the
 * letters around it that did not change.
 *
 * @param previousText - The text the offset is in
 * @param nextText - The text it became
 * @param offset - In UTF-16 units, from 0 to the length of `previousText`
 * @param isEarlierEnd - Whether it is where a selection begins: words put in right in
 *   front of a selection are then not taken into it. False for a caret and for the later end
 */
export const calcFollowedOffset = (
	previousText: string,
	nextText: string,
	offset: number,
	isEarlierEnd: boolean,
): number => {
	const sharedLimit = Math.min(previousText.length, nextText.length);
	let sharedAtStart = 0;
	while (
		sharedAtStart < sharedLimit &&
		previousText[sharedAtStart] === nextText[sharedAtStart]
	) {
		sharedAtStart++;
	}
	// Counted by itself: cut short by what is shared at the start, `the big |blue car`
	// become `the blue car` would have the caret in `blue`.
	let sharedAtEnd = 0;
	while (
		sharedAtEnd < sharedLimit &&
		previousText[previousText.length - 1 - sharedAtEnd] ===
			nextText[nextText.length - 1 - sharedAtEnd]
	) {
		sharedAtEnd++;
	}

	const offsetFromEnd = previousText.length - offset;
	const changedEnd =
		nextText.length - Math.min(sharedAtEnd, sharedLimit - sharedAtStart);
	let nextOffset = Math.min(offset, changedEnd);
	if (isEarlierEnd ? offset < sharedAtStart : offset <= sharedAtStart) {
		nextOffset = offset;
	} else if (offsetFromEnd <= sharedAtEnd) {
		nextOffset = nextText.length - offsetFromEnd;
	}
	return isInsideCharacter(nextText, nextOffset) ? nextOffset + 1 : nextOffset;
};

/** The id of a block in the document, that of an object the page does not know included. */
export const readBlockId = ({ type, attrs }: Node): string | null =>
	type === pageSchema.nodes.unknownBlock ? attrs.object.id : attrs.id;

/** The place in front of a block; null once the page has no block of the id. */
export const findBlockPosition = (
	pageNode: Node,
	blockId: string | null,
): number | null => {
	let blockPosition: number | null = null;
	pageNode.forEach((block, position) => {
		if (blockId !== null && readBlockId(block) === blockId) {
			blockPosition = position;
		}
	});
	return blockPosition;
};

/** A paragraph's text with one character for each of its positions. */
const readParagraphText = (paragraph: Node): string =>
	paragraph.textBetween(0, paragraph.content.size);

/** The caret's first place on a page: the start of its first text, or the block a page without text is. */
export const createFirstSelection = (pageNode: Node): Selection =>
	Selection.findFrom(pageNode.resolve(0), 1, true) ??
	Selection.atStart(pageNode);

/** The end of the text before the changed run, or the start of that after; the other way round for `isEarlierEnd`. */
const findPlaceBesideRun = (
	pageNode: Node,
	run: { start: number; end: number },
	isEarlierEnd: boolean,
): number => {
	const before = Selection.findFrom(pageNode.resolve(run.start), -1, true);
	const after = Selection.findFrom(pageNode.resolve(run.end), 1, true);
	return (
		(isEarlierEnd ? (after ?? before) : (before ?? after)) ??
		createFirstSelection(pageNode)
	).from;
};

type FollowSelectionParams = {
	/** The page before the change, with what is selected on it. */
	state: EditorState;
	/** The page as it is after a change made elsewhere. */
	nextPageNode: Node;
	/** The run of blocks of `nextPageNode` the two differ in, as positions on it. */
	changedRun: { start: number; end: number };
};

/**
 * Finds what is selected on a page changed elsewhere: the same paragraphs by their ids, and
 * in them the same letters (calcFollowedOffset).
 */
export const followSelection = ({
	state: { selection },
	nextPageNode,
	changedRun,
}: FollowSelectionParams): Selection => {
	if (selection instanceof AllSelection) {
		return new AllSelection(nextPageNode);
	}
	if (selection instanceof NodeSelection) {
		const position = findBlockPosition(
			nextPageNode,
			readBlockId(selection.node),
		);
		if (
			position !== null &&
			NodeSelection.isSelectable(nextPageNode.nodeAt(position)!)
		) {
			return NodeSelection.create(nextPageNode, position);
		}
	}

	const followEnd = ($end: ResolvedPos, isEarlierEnd: boolean): number => {
		const paragraph = $end.parent;
		const position =
			$end.depth === 0
				? null
				: findBlockPosition(nextPageNode, readBlockId(paragraph));
		const nextParagraph =
			position === null ? null : nextPageNode.nodeAt(position)!;
		if (position === null || !nextParagraph!.isTextblock) {
			return findPlaceBesideRun(nextPageNode, changedRun, isEarlierEnd);
		}
		return (
			position +
			1 +
			calcFollowedOffset(
				readParagraphText(paragraph),
				readParagraphText(nextParagraph!),
				$end.parentOffset,
				isEarlierEnd,
			)
		);
	};
	const { $from, $to } = selection;
	const nextTo = followEnd($to, false);
	const nextFrom =
		selection instanceof TextSelection && !selection.empty
			? Math.min(followEnd($from, true), nextTo)
			: nextTo;
	if (!nextPageNode.resolve(nextTo).parent.isTextblock) {
		return createFirstSelection(nextPageNode);
	}
	return selection.head < selection.anchor
		? TextSelection.create(nextPageNode, nextTo, nextFrom)
		: TextSelection.create(nextPageNode, nextFrom, nextTo);
};
