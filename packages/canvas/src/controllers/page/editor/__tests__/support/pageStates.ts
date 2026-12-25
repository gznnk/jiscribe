import type { ObjectDoc, ParagraphDoc } from "@jiscribe/doc";
import { readPage } from "@jiscribe/doc";
import { history } from "prosemirror-history";
import type { Transaction } from "prosemirror-state";
import { EditorState, NodeSelection, TextSelection } from "prosemirror-state";

import {
	createFileOfBlocks,
	createParagraph,
} from "../../../__tests__/support/createPageDoc";
import { convertPageNodeToFile } from "../../convertPageNodeToFile";
import { createPageNode } from "../../createPageNode";
import { createFirstSelection, findBlockPosition } from "../../followSelection";
import { applyPageTransaction } from "../../pageTransactions";
import { createParagraphRepairPlugin } from "../../plugins/createParagraphRepairPlugin";
import { createSelectionMarkPlugin } from "../../plugins/createSelectionMarkPlugin";

/** A state of a page as the editor makes one, without the plugins that draw. */
export const createPageState = (blocks: ObjectDoc[]): EditorState => {
	const doc = createPageNode(createFileOfBlocks(blocks));
	return EditorState.create({
		doc,
		selection: createFirstSelection(doc),
		plugins: [
			createParagraphRepairPlugin(),
			createSelectionMarkPlugin(),
			history({ depth: 500, newGroupDelay: 1000 }),
		],
	});
};

/** A place in the text of a block, as many characters from its start. */
export type TextPlace = [blockId: string, offset: number];

const resolvePlace = ({ doc }: EditorState, [id, offset]: TextPlace): number =>
	findBlockPosition(doc, id)! + 1 + offset;

/** Selects from one place to another, or puts the caret at the one given. */
export const selectText = (
	state: EditorState,
	anchor: TextPlace,
	head = anchor,
): EditorState =>
	state.apply(
		state.tr.setSelection(
			TextSelection.create(
				state.doc,
				resolvePlace(state, anchor),
				resolvePlace(state, head),
			),
		),
	);

export const selectBlock = (state: EditorState, id: string): EditorState =>
	state.apply(
		state.tr.setSelection(
			NodeSelection.create(state.doc, findBlockPosition(state.doc, id)!),
		),
	);

/** Applies what a command made of the state, or nothing. */
export const applyOrKeep = (
	state: EditorState,
	transaction: Transaction | null,
): EditorState =>
	transaction === null ? state : applyPageTransaction(state, transaction);

export const readBlocks = (state: EditorState): ObjectDoc[] =>
	readPage(convertPageNodeToFile(state.doc))!.children;

/**
 * The blocks as `kind level: text`, the caret or the ends of the selection in the text as
 * `|`; a new id as `new`, one of the page before as itself.
 */
export const describePage = (state: EditorState): string[] => {
	const { selection } = state;
	const descriptions: string[] = [];
	state.doc.forEach((block, position) => {
		if (block.type.name === "unknownBlock") {
			const isSelected =
				selection instanceof NodeSelection && selection.from === position;
			descriptions.push(
				`${block.attrs.object.id} unknown${isSelected ? " selected" : ""}`,
			);
			return;
		}
		const { id, kind = "code", listLevel = 0 } = block.attrs;
		let text = block.textBetween(0, block.content.size);
		const ends = selection.empty
			? [selection.to]
			: [selection.to, selection.from];
		for (const end of ends) {
			const offset = end - position - 1;
			if (offset >= 0 && offset <= block.content.size) {
				text = `${text.slice(0, offset)}|${text.slice(offset)}`;
			}
		}
		descriptions.push(
			`${id.length > 20 ? "new" : id} ${kind}${listLevel > 0 ? ` ${listLevel}` : ""}: ${text}`,
		);
	});
	return descriptions;
};

/** A paragraph of a kind saying something; its id is the first word of it when none is given. */
export const paragraphOf = (
	kind: ParagraphDoc["kind"],
	id: string,
	text: ParagraphDoc["text"] = "",
	listLevel?: number,
): ParagraphDoc =>
	createParagraph(id, {
		...(kind !== "body" && { kind }),
		...(listLevel !== undefined && { listLevel }),
		...(text !== "" && { text }),
	});
