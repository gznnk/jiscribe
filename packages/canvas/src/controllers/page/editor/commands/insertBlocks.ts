import type { Node } from "prosemirror-model";
import { Fragment, Slice } from "prosemirror-model";
import type { EditorState, Transaction } from "prosemirror-state";
import { NodeSelection, TextSelection } from "prosemirror-state";

import { deleteSelectedText } from "./deleteSelectedText";
import { placeOpenSlice } from "./placeOpenSlice";
import { convertBlockContent } from "../convertBlockContent";
import { readBlockId } from "../followSelection";
import { pageSchema } from "../pageSchema";
import { markOwnStep } from "../pageTransactions";

const { paragraph, codeBlock } = pageSchema.nodes;

const readText = (block: Node): string =>
	block.textBetween(0, block.content.size);

/** Whether a block is an empty paragraph of running text, which what is put in takes the place of. */
const isEmptyBody = ({ type, attrs, content }: Node): boolean =>
	type === paragraph && attrs.kind === "body" && content.size === 0;

/**
 * Gives each block an id no other has: its own where that is free, else a new one. Not
 * left to createParagraphRepairPlugin, which would do it by a step each, in quadratic time
 * together.
 */
const giveIds = (
	blocks: readonly Node[],
	takenIds: ReadonlySet<string | null>,
): Node[] => {
	const seenIds = new Set(takenIds).add(null);
	return blocks.map((block) => {
		const id = seenIds.has(block.attrs.id)
			? crypto.randomUUID()
			: block.attrs.id;
		seenIds.add(id);
		return id === block.attrs.id
			? block
			: block.type.create({ ...block.attrs, id }, block.content);
	});
};

/**
 * Puts blocks from outside in place of the selection. They take the place of an empty
 * paragraph of running text; in any other the first goes on in the text before the caret
 * and what stood behind the caret goes on after the last (placeOpenSlice). In code they are
 * one run of text; with a block selected they go in below it, and it stays.
 *
 * @param blocks - Paragraphs and blocks of code, their values checked (cleanPastedSlice).
 *   One keeps its id where the page has none of that id, nor any block before it
 * @param codeText - What goes into code in place of the text of the blocks
 * @returns The change, a step of its own; null when there is nothing to put in, for the
 *   page and what is selected on it to stay as they are
 */
export const createInsertedBlocksTransaction = (
	state: EditorState,
	blocks: readonly Node[],
	codeText = blocks.map(readText).join("\n"),
): Transaction | null => {
	const transaction = markOwnStep(state.tr);
	const { selection } = state;
	const putCaretAt = (position: number): Transaction =>
		transaction
			.setSelection(TextSelection.create(transaction.doc, position))
			.scrollIntoView();
	/** Puts the blocks in between two others or in the place of one, and the caret at their end. */
	const placeBlocks = (from: number, to: number, placed: Node[]) => {
		const { size } = Fragment.from(placed);
		transaction.replaceWith(from, to, placed);
		return putCaretAt(from + size - 1);
	};
	const readTakenIds = (replacedBlock?: Node): Set<string | null> =>
		new Set([
			transaction.doc.attrs.pageId,
			...transaction.doc.children
				.filter((block) => block !== replacedBlock)
				.map(readBlockId),
		]);

	if (selection instanceof NodeSelection) {
		return blocks.length === 0
			? null
			: placeBlocks(
					selection.to,
					selection.to,
					giveIds(blocks, readTakenIds()),
				);
	}
	deleteSelectedText(transaction);
	const { from, $from } = transaction.selection;
	const { parent: target } = $from;
	if (target.type === codeBlock) {
		return codeText === ""
			? null
			: transaction.insertText(codeText, from).scrollIntoView();
	}
	if (blocks.length === 0) {
		return null;
	}
	const [firstBlock, ...otherBlocks] = blocks;
	if (isEmptyBody(target)) {
		const takenIds = readTakenIds(target);
		const { id, meta } = target.attrs;
		const isIdTaken =
			firstBlock.attrs.id === null || takenIds.has(firstBlock.attrs.id);
		const firstId = isIdTaken ? id : firstBlock.attrs.id;
		return placeBlocks(
			$from.before(),
			$from.after(),
			giveIds(
				[
					firstBlock.type.create(
						{
							...firstBlock.attrs,
							id: firstId,
							meta: firstId === id ? meta : null,
						},
						firstBlock.content,
					),
					...otherBlocks,
				],
				takenIds,
			),
		);
	}
	if (otherBlocks.length === 0 && firstBlock.content.size === 0) {
		return null;
	}
	const slice = new Slice(
		Fragment.from([
			paragraph.create(null, convertBlockContent(firstBlock, paragraph)),
			...giveIds(otherBlocks, readTakenIds()),
		]),
		1,
		1,
	);
	placeOpenSlice(transaction, from, slice);
	return putCaretAt(from + slice.size);
};
