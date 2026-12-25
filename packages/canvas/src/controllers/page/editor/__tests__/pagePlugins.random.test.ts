// @vitest-environment jsdom

import type { ObjectDoc } from "@jiscribe/doc";
import { calcParagraphMarkers, ParagraphKinds } from "@jiscribe/doc";
import { redo, undo } from "prosemirror-history";
import type { Node } from "prosemirror-model";
import { DOMSerializer } from "prosemirror-model";
import type { EditorState, Transaction } from "prosemirror-state";
import { Selection, TextSelection } from "prosemirror-state";
import { EditorView } from "prosemirror-view";
import { afterEach, describe, expect, it } from "vitest";

import { expectReadBack } from "./support/expectReadBack";
import { createPageState, paragraphOf, readBlocks } from "./support/pageStates";
import { TEXT_FORMATS } from "../../../style/TextFormat";
import {
	createFileOfBlocks,
	createUnknownBlock,
} from "../../__tests__/support/createPageDoc";
import {
	LIST_LEVEL_ATTRIBUTE,
	PARAGRAPH_KIND_ATTRIBUTE,
	UNKNOWN_TYPE_ATTRIBUTE,
} from "../../pageDomAttributes";
import { applyPageDoc } from "../applyPageDoc";
import { createListLevelTransaction } from "../commands/changeListLevel";
import {
	createSymbolTransaction,
	isTextPutAtCaret,
} from "../commands/convertTypedSymbol";
import {
	createInsertedTextTransaction,
	createTypedTextTransaction,
} from "../commands/insertText";
import {
	createBackspaceTransaction,
	createDeleteTransaction,
} from "../commands/joinParagraph";
import { createParagraphKindTransaction } from "../commands/setParagraphKind";
import {
	createFormatToggleTransaction,
	createStyleTransaction,
} from "../commands/setTextStyle";
import {
	createEnterTransaction,
	createLineBreakTransaction,
	createPlainerKindTransaction,
} from "../commands/splitParagraph";
import { createHeadingNumbersTransaction } from "../commands/toggleHeadingNumbers";
import { createPageNode } from "../createPageNode";
import { readBlockId } from "../followSelection";
import { pageSchema } from "../pageSchema";
import { applyPageTransaction } from "../pageTransactions";
import { createParagraphMarkerPlugin } from "../plugins/createParagraphMarkerPlugin";
import {
	readMarkedIds,
	setSelectionMarks,
} from "../plugins/createSelectionMarkPlugin";

/**
 * The plugins that look only at what a change touched, against a look at the whole page,
 * over changes drawn at random. A run is told by its seed.
 */

const EDITS_PER_RUN = 150;

/** Numbers from 0 up to a limit, exclusive, the same ones for the same seed (mulberry32). */
const createRandom = (seed: number) => {
	let state = seed;
	return (limit: number): number => {
		state = (state + 0x6d2b79f5) | 0;
		let mixed = Math.imul(state ^ (state >>> 15), 1 | state);
		mixed = (mixed + Math.imul(mixed ^ (mixed >>> 7), 61 | mixed)) ^ mixed;
		return Math.floor((((mixed ^ (mixed >>> 14)) >>> 0) / 2 ** 32) * limit);
	};
};
type Random = ReturnType<typeof createRandom>;

let newIdCount = 0;
const createRandomBlock = (random: Random): ObjectDoc => {
	const id = `n${newIdCount++}`;
	return random(6) === 0
		? createUnknownBlock(id, "chart")
		: paragraphOf(
				ParagraphKinds[random(ParagraphKinds.length)],
				id,
				["", "text", "two\nlines"][random(3)],
				random(3),
			);
};

/** What a program of the page's own might do to it, in ways no key does. */
const changeByHand = (state: EditorState, random: Random): Transaction => {
	const { doc, tr: transaction } = state;
	const index = random(doc.childCount);
	const position = doc.children
		.slice(0, index)
		.reduce((sum, { nodeSize }) => sum + nodeSize, 0);
	const block = doc.child(index);
	const isParagraph = block.type === pageSchema.nodes.paragraph;
	switch (random(5)) {
		case 0:
			// One id twice.
			return block.isTextblock
				? transaction.insert(random(2) === 0 ? 0 : position, block)
				: transaction;
		case 1:
			return doc.childCount > 1
				? transaction.delete(position, position + block.nodeSize)
				: transaction;
		case 2:
			return isParagraph
				? transaction.setNodeAttribute(position, "listLevel", random(3))
				: transaction;
		case 3:
			return isParagraph
				? transaction.setNodeAttribute(
						position,
						"kind",
						["bullet", "numbered", "heading1", "body"][random(4)],
					)
				: transaction;
		default:
			return block.isTextblock
				? transaction.insertText("\n", position + 1)
				: transaction;
	}
};

const changeElsewhere = (state: EditorState, random: Random): EditorState => {
	const blocks = [...readBlocks(state)];
	for (let i = random(3); i >= 0; i--) {
		const index = random(blocks.length + 1);
		const [taken] = blocks.splice(index, random(2));
		blocks.splice(
			random(blocks.length + 1),
			0,
			taken === undefined || random(2) === 0
				? createRandomBlock(random)
				: taken,
		);
	}
	return applyPageDoc(
		state,
		createPageNode(
			createFileOfBlocks(blocks, { headingNumbers: random(2) === 0 }),
		),
	);
};

const EDITS: Record<
	string,
	(state: EditorState, random: Random) => Transaction | null
> = {
	type: (state) => createTypedTextTransaction(state, "x"),
	enter: createEnterTransaction,
	break: createLineBreakTransaction,
	backspace: createBackspaceTransaction,
	delete: createDeleteTransaction,
	paste: (state) => createInsertedTextTransaction(state, "one\ntwo\nthree"),
	plainer: (state) =>
		state.selection.$from.depth > 0
			? createPlainerKindTransaction(state)
			: null,
	kind: (state, random) =>
		createParagraphKindTransaction(
			state,
			ParagraphKinds[random(ParagraphKinds.length)],
		),
	level: (state, random) =>
		createListLevelTransaction(state, random(3) === 0 ? "out" : "in"),
	format: (state, random) =>
		createFormatToggleTransaction(
			state,
			TEXT_FORMATS[random(TEXT_FORMATS.length)],
		),
	color: (state, random) =>
		createStyleTransaction(state, {
			kind: "fontColor",
			color: ["", "#ef4444"][random(2)],
		}),
	typeSymbol: (state, random) => {
		const { $from } = state.selection;
		if ($from.depth === 0) {
			return null;
		}
		const transaction = state.tr.insertText(
			["# ", "- ", "1. ", "``` "][random(4)],
			$from.start(),
		);
		return transaction.setSelection(
			TextSelection.create(
				transaction.doc,
				transaction.mapping.map($from.start()),
			),
		);
	},
	headingNumbers: createHeadingNumbersTransaction,
	byHand: changeByHand,
	select: (state, random) => {
		const [$start, $end] = [0, 0].map(() =>
			state.doc.resolve(random(state.doc.content.size + 1)),
		);
		return state.tr.setSelection(
			random(2) === 0
				? Selection.near($start)
				: TextSelection.between($start, $end),
		);
	},
	mark: (state, random) =>
		setSelectionMarks(
			state.tr,
			readBlocks(state)
				.filter(() => random(2) === 0)
				.map(({ id }) => id),
		),
};

/** What the repair plugin is to leave: every id there and once, no "\n" in a paragraph's characters. */
const expectRepaired = ({ doc }: EditorState): void => {
	const ids = doc.children.map(readBlockId);
	if (readBlocks({ doc } as EditorState).length > 0) {
		expect(ids).not.toContain(null);
	}
	expect(new Set(ids).size).toBe(ids.length);
	doc.descendants((node, _position, parent) => {
		if (node.isText && parent!.type === pageSchema.nodes.paragraph) {
			expect(node.text).not.toContain("\n");
		}
	});
};

/** The marker of each block, counted over the whole page. */
const calcMarkers = ({ children, attrs }: Node): (string | null)[] =>
	calcParagraphMarkers(
		children.map((block) =>
			block.type === pageSchema.nodes.unknownBlock
				? null
				: {
						kind: block.attrs.kind ?? "code",
						listLevel: block.attrs.listLevel,
					},
		),
		attrs.headingNumbers,
	);

/** What a block's element says of it, by which it is drawn and read back. */
const readElementSpec = (element: Element) => [
	element.tagName,
	...[
		PARAGRAPH_KIND_ATTRIBUTE,
		LIST_LEVEL_ATTRIBUTE,
		UNKNOWN_TYPE_ATTRIBUTE,
	].map((name) => element.getAttribute(name)),
];

let view: EditorView | null = null;

afterEach(() => {
	view?.destroy();
	view = null;
});

describe("the page after any changes", () => {
	it.each(Array.from({ length: 12 }, (_, seed) => seed))(
		"has its ids, line breaks, markers and marks as a look at all of it has them, seed %i",
		(seed) => {
			const random = createRandom(seed);
			const shownView = new EditorView(document.body, {
				state: createPageState(
					Array.from({ length: 6 }, () => createRandomBlock(random)),
				),
				plugins: [createParagraphMarkerPlugin()],
			});
			view = shownView;
			const serializer = DOMSerializer.fromSchema(pageSchema);
			const names = Object.keys(EDITS);
			for (let i = 0; i < EDITS_PER_RUN; i++) {
				const { state } = shownView;
				const choice = random(names.length + 3);
				if (choice === names.length) {
					undo(state, (transaction) => {
						shownView.updateState(state.apply(transaction));
					});
				} else if (choice === names.length + 1) {
					redo(state, (transaction) => {
						shownView.updateState(state.apply(transaction));
					});
				} else if (choice === names.length + 2) {
					shownView.updateState(changeElsewhere(state, random));
				} else {
					const transaction = EDITS[names[choice]](state, random);
					if (transaction !== null) {
						shownView.updateState(applyPageTransaction(state, transaction));
						const symbolTransaction = isTextPutAtCaret(transaction)
							? createSymbolTransaction(shownView.state)
							: null;
						if (symbolTransaction !== null) {
							shownView.updateState(
								applyPageTransaction(shownView.state, symbolTransaction),
							);
						}
					}
				}

				const { doc } = shownView.state;
				expectRepaired(shownView.state);
				const elements = [...shownView.dom.children];
				expect(
					elements.map((element) => element.getAttribute("data-marker")),
				).toEqual(calcMarkers(doc));
				expect(elements.map(readElementSpec)).toEqual(
					doc.children.map((block) =>
						readElementSpec(serializer.serializeNode(block) as Element),
					),
				);
				const markedIds = readMarkedIds(shownView.state);
				expect(
					elements.map((element) => element.hasAttribute("data-selected")),
				).toEqual(
					doc.children.map((block) => markedIds.has(readBlockId(block) ?? "")),
				);
			}
			expectReadBack(shownView.state);
		},
	);
});
