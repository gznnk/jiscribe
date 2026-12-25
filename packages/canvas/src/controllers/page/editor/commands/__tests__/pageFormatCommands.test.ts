import type { ObjectDoc, ParagraphDoc, TextRun } from "@jiscribe/doc";
import { ParagraphKinds } from "@jiscribe/doc";
import { undo } from "prosemirror-history";
import type { EditorState, Transaction } from "prosemirror-state";
import { AllSelection } from "prosemirror-state";
import { describe, expect, it } from "vitest";

import { createUnknownBlock } from "../../../__tests__/support/createPageDoc";
import { PARAGRAPH_SYMBOLS } from "../../../paragraphSymbols";
import { expectReadBack } from "../../__tests__/support/expectReadBack";
import type { TextPlace } from "../../__tests__/support/pageStates";
import {
	applyOrKeep,
	createPageState,
	describePage,
	paragraphOf,
	readBlocks,
	selectBlock,
	selectText,
} from "../../__tests__/support/pageStates";
import { readSelectedLetters, readTextStyles } from "../../pageTextStyles";
import { createListLevelTransaction } from "../changeListLevel";
import { createSymbolTransaction } from "../convertTypedSymbol";
import { createTypedTextTransaction } from "../insertText";
import { createLinkSelectionTransaction } from "../selectLink";
import { createParagraphKindTransaction } from "../setParagraphKind";
import {
	createFormatToggleTransaction,
	createHighlightToggleTransaction,
	createStyleTransaction,
} from "../setTextStyle";
import {
	createEnterTransaction,
	createLineBreakTransaction,
} from "../splitParagraph";
import { createHeadingNumbersTransaction } from "../toggleHeadingNumbers";

/** What the pills, the menu over the text and the symbols do to a page. */

const applyAndCheck = (
	state: EditorState,
	transaction: Transaction | null,
): EditorState => {
	const nextState = applyOrKeep(state, transaction);
	expectReadBack(nextState);
	return nextState;
};

const selectAll = (state: EditorState): EditorState =>
	state.apply(state.tr.setSelection(new AllSelection(state.doc)));

const readTexts = (state: EditorState) =>
	readBlocks(state).map(({ text }: ObjectDoc & { text?: unknown }) => text);

describe("setting a kind", () => {
	const setKind = (
		blocks: ObjectDoc[],
		kind: ParagraphDoc["kind"],
		...[anchor, head]: [TextPlace, TextPlace?]
	) => {
		const state = selectText(createPageState(blocks), anchor, head);
		return applyAndCheck(state, createParagraphKindTransaction(state, kind!));
	};

	it("changes every paragraph the selection touches and keeps the selection", () => {
		const blocks = [
			paragraphOf("body", "a", "one"),
			paragraphOf("heading1", "b", "two"),
			paragraphOf("body", "c", "three"),
			paragraphOf("body", "d", "four"),
		];
		expect(describePage(setKind(blocks, "quote", ["a", 2], ["c", 1]))).toEqual([
			"a quote: on|e",
			"b quote: two",
			"c quote: t|hree",
			"d body: four",
		]);
	});

	it("leaves an unknown block alone", () => {
		const state = selectAll(
			createPageState([
				paragraphOf("body", "a", "one"),
				createUnknownBlock("b", "chart"),
				paragraphOf("body", "c", "two"),
			]),
		);
		const nextState = applyAndCheck(
			state,
			createParagraphKindTransaction(state, "bullet"),
		);
		expect(
			describePage(nextState).map((text) => text.replace(/\|/g, "")),
		).toEqual(["a bullet: one", "b unknown", "c bullet: two"]);
		const blockState = selectBlock(state, "b");
		expect(createParagraphKindTransaction(blockState, "bullet")).toBeNull();
	});

	it("keeps the level from list to list alone", () => {
		const item = paragraphOf("bullet", "a", "one", 2);
		expect(describePage(setKind([item], "numbered", ["a", 0]))).toEqual([
			"a numbered 2: |one",
		]);
		const quote = setKind([item], "quote", ["a", 0]);
		expect(describePage(quote)).toEqual(["a quote: |one"]);
		expect(
			describePage(
				applyAndCheck(quote, createParagraphKindTransaction(quote, "bullet")),
			),
		).toEqual(["a bullet: |one"]);
	});

	it("goes to code and back, the marks lost and the line breaks kept", () => {
		const meta = { name: "note" } as ObjectDoc["meta"];
		const code = setKind(
			[
				{
					...paragraphOf("body", "a", [
						{ text: "one\n", fontWeight: "bold" },
						{ text: "two" },
					]),
					meta,
				},
			],
			"code",
			["a", 5],
		);
		expect(readBlocks(code)).toEqual([
			{ id: "a", type: "paragraph", kind: "code", text: "one\ntwo", meta },
		]);
		expect(code.selection.$from.parentOffset).toBe(5);
		const body = applyAndCheck(
			code,
			createParagraphKindTransaction(code, "body"),
		);
		expect(readBlocks(body)).toEqual([
			{ id: "a", type: "paragraph", text: "one\ntwo", meta },
		]);
	});

	it("changes nothing where all are of the kind already", () => {
		for (const kind of ParagraphKinds) {
			const state = selectAll(createPageState([paragraphOf(kind, "a", "one")]));
			expect(createParagraphKindTransaction(state, kind)).toBeNull();
		}
	});
});

describe("moving list items", () => {
	const move = (
		levels: (number | null)[],
		direction: "in" | "out",
		first = 0,
		last = levels.length - 1,
	) => {
		const state = selectText(
			createPageState(
				levels.map((level, index) =>
					level === null
						? paragraphOf("body", `p${index}`, "x")
						: paragraphOf("bullet", `p${index}`, "x", level),
				),
			),
			[`p${first}`, 0],
			[`p${last}`, 1],
		);
		const transaction = createListLevelTransaction(state, direction);
		return transaction === null
			? null
			: readBlocks(applyAndCheck(state, transaction)).map((block) =>
					(block as ParagraphDoc).kind === "bullet"
						? ((block as ParagraphDoc).listLevel ?? 0)
						: null,
				);
	};

	it("goes in from the top, each against the one above as it then stands", () => {
		expect(move([0, 0, 0], "in")).toEqual([0, 1, 1]);
		expect(move([0, 0, 1], "in")).toEqual([0, 1, 2]);
		expect(move([0, 0, 0], "in", 2)).toEqual([0, 0, 1]);
		expect(move([0, 1, 2], "in", 2)).toBeNull();
	});

	it("does not move the first after something that is no list item", () => {
		expect(move([0, null, 0], "in", 2)).toBeNull();
		expect(move([null], "in")).toBeNull();
	});

	it("leaves one deeper than it may be where it is, and none past the deepest", () => {
		expect(move([0, 3], "in", 1)).toBeNull();
		expect(move([8, 8], "in", 1)).toBeNull();
	});

	it("goes out as far as the outermost", () => {
		expect(move([0, 1, 2, null], "out")).toEqual([0, 0, 1, null]);
		expect(move([0], "out")).toBeNull();
	});
});

describe("symbols", () => {
	const typeInto = (block: ParagraphDoc, text: string, offset = 0) => {
		const state = selectText(createPageState([block]), [block.id, offset]);
		return [...text].reduce(
			(current, character) =>
				applyOrKeep(current, createTypedTextTransaction(current, character)),
			state,
		);
	};
	const rows = PARAGRAPH_SYMBOLS.flatMap(({ kind, symbols }) =>
		symbols.flatMap((symbol) => [
			[symbol, " ", kind] as const,
			[symbol, "\u3000", kind] as const,
		]),
	);

	it("are these", () => {
		expect(rows.map(([symbol, , kind]) => `${symbol} ${kind}`)).toEqual(
			[
				"# heading1",
				"＃ heading1",
				"## heading2",
				"＃＃ heading2",
				"### heading3",
				"＃＃＃ heading3",
				"- bullet",
				"* bullet",
				"・ bullet",
				"1. numbered",
				"1) numbered",
				"１． numbered",
				"> quote",
				"＞ quote",
				"``` code",
			].flatMap((row) => [row, row]),
		);
	});

	it.each(rows)(
		"%s and %j make a %s, undone in one step",
		(symbol, space, kind) => {
			const state = typeInto(paragraphOf("body", "a", "text"), symbol + space);
			const converted = applyAndCheck(state, createSymbolTransaction(state));
			expect(describePage(converted)).toEqual([`a ${kind}: |text`]);
			let undone = converted;
			undo(converted, (transaction) => {
				undone = converted.apply(transaction);
			});
			expect(describePage(undone)).toEqual([`a body: ${symbol}${space}|text`]);
		},
	);

	it.each([
		["with something in front", paragraphOf("body", "a", "x"), "- ", 1],
		["with a line break in front", paragraphOf("body", "a", "\n"), "- ", 1],
		["with a line break in between", paragraphOf("body", "a", "-\n"), " ", 2],
		["without the space", paragraphOf("body", "a"), "-", 0],
		["that are none", paragraphOf("body", "a"), "2. ", 0],
		["for the kind it is of", paragraphOf("bullet", "a"), "- ", 0],
		["in code", paragraphOf("code", "a"), "# ", 0],
	] as const)("stay as typed %s", (_what, block, text, offset) => {
		expect(createSymbolTransaction(typeInto(block, text, offset))).toBeNull();
	});

	it("keep the level of a list item, and the marks behind them", () => {
		const state = typeInto(
			paragraphOf("bullet", "a", [{ text: "bold", fontWeight: "bold" }], 2),
			"1. ",
		);
		expect(
			readBlocks(applyAndCheck(state, createSymbolTransaction(state))),
		).toEqual([
			paragraphOf("numbered", "a", [{ text: "bold", fontWeight: "bold" }], 2),
		]);
	});
});

describe("styling the selected text", () => {
	const BOLD: TextRun = { text: "bold", fontWeight: "bold" };

	it("makes partly bold text all bold, then all plain", () => {
		const state = selectAll(
			createPageState([
				paragraphOf("body", "a", [{ text: "one " }, BOLD]),
				paragraphOf("code", "b", "code"),
				paragraphOf("body", "c", "two"),
			]),
		);
		const bold = applyAndCheck(
			state,
			createFormatToggleTransaction(state, "bold"),
		);
		expect(readTexts(bold)).toEqual([
			[{ text: "one bold", fontWeight: "bold" }],
			"code",
			[{ text: "two", fontWeight: "bold" }],
		]);
		const plain = applyAndCheck(
			bold,
			createFormatToggleTransaction(bold, "bold"),
		);
		expect(readTexts(plain)).toEqual(["one bold", "code", "two"]);
	});

	it("styles the selected letters alone, and keeps them selected", () => {
		const state = selectText(
			createPageState([
				paragraphOf("body", "a", "one"),
				paragraphOf("body", "b", "two"),
			]),
			["a", 1],
			["b", 2],
		);
		const italic = applyAndCheck(
			state,
			createFormatToggleTransaction(state, "italic"),
		);
		expect(readTexts(italic)).toEqual([
			[{ text: "o" }, { text: "ne", fontStyle: "italic" }],
			[{ text: "tw", fontStyle: "italic" }, { text: "o" }],
		]);
		expect(describePage(italic)).toEqual(["a body: o|ne", "b body: tw|o"]);
	});

	it("writes a normal weight in a heading, and takes the bold off it by none", () => {
		const state = selectAll(
			createPageState([paragraphOf("heading1", "a", "one")]),
		);
		const plain = applyAndCheck(
			state,
			createFormatToggleTransaction(state, "bold"),
		);
		expect(readTexts(plain)).toEqual([[{ text: "one", fontWeight: "normal" }]]);
		const bold = applyAndCheck(
			plain,
			createFormatToggleTransaction(plain, "bold"),
		);
		expect(readTexts(bold)).toEqual(["one"]);
	});

	it("leaves an underline of the file beside the strikethrough", () => {
		const state = selectAll(
			createPageState([
				paragraphOf("body", "a", [
					{ text: "one", textDecoration: "underline" },
				]),
			]),
		);
		const struck = applyAndCheck(
			state,
			createFormatToggleTransaction(state, "strikethrough"),
		);
		expect(readTexts(struck)).toEqual([
			[{ text: "one", textDecoration: "underline line-through" }],
		]);
		const back = applyAndCheck(
			struck,
			createFormatToggleTransaction(struck, "strikethrough"),
		);
		expect(readTexts(back)).toEqual(readTexts(state));
	});

	it("takes every style off by the value that says none", () => {
		const styled = selectAll(
			createPageState([
				paragraphOf("body", "a", [
					{
						text: "one",
						fontWeight: "bold",
						fontStyle: "italic",
						textDecoration: "line-through",
						code: true,
						highlight: "#ff0000",
						fontColor: "#00ff00",
						link: "https://example.com",
					},
				]),
			]),
		);
		const plain = (
			[
				{ kind: "fontWeight", weight: "normal" },
				{ kind: "fontStyle", style: "normal" },
				{ kind: "strikethrough", on: false },
				{ kind: "code", on: false },
				{ kind: "highlight", color: undefined },
				{ kind: "fontColor", color: "" },
				{ kind: "link", url: undefined },
			] as const
		).reduce(
			(state, intent) =>
				applyAndCheck(state, createStyleTransaction(state, intent as never)),
			styled,
		);
		expect(readTexts(plain)).toEqual(["one"]);
	});

	it("takes no style a page has none of, and changes nothing for one that is there", () => {
		const state = selectAll(
			createPageState([paragraphOf("body", "a", [BOLD])]),
		);
		expect(createFormatToggleTransaction(state, "underline")).toBeNull();
		expect(
			createStyleTransaction(state, { kind: "fill", color: "#fff" } as never),
		).toBeNull();
		expect(
			createStyleTransaction(state, { kind: "fontColor", color: "" }),
		).toBeNull();
	});

	it("does nothing in code and for an unknown block", () => {
		const state = createPageState([
			paragraphOf("code", "a", "code"),
			createUnknownBlock("b", "chart"),
		]);
		for (const selected of [
			selectText(state, ["a", 0]),
			selectText(state, ["a", 0], ["a", 2]),
			selectBlock(state, "b"),
		]) {
			expect(createFormatToggleTransaction(selected, "bold")).toBeNull();
			expect(createHighlightToggleTransaction(selected, null)).toBeNull();
		}
	});

	it("highlights all of it where some is, in the color last picked", () => {
		const state = selectAll(
			createPageState([
				paragraphOf("body", "a", [
					{ text: "one", highlight: "#111111" },
					{ text: "two" },
				]),
			]),
		);
		const all = applyAndCheck(
			state,
			createHighlightToggleTransaction(state, "#222222"),
		);
		expect(readTexts(all)).toEqual([
			[{ text: "onetwo", highlight: "#222222" }],
		]);
		expect(
			readTexts(
				applyAndCheck(all, createHighlightToggleTransaction(all, "#333333")),
			),
		).toEqual(["onetwo"]);
	});
});

describe("a style for what is typed next", () => {
	const typeX = (state: EditorState) =>
		applyAndCheck(state, createTypedTextTransaction(state, "x"));
	const toggleBold = (state: EditorState) => {
		const transaction = createFormatToggleTransaction(state, "bold");
		expect(transaction!.docChanged).toBe(false);
		return state.apply(transaction!);
	};

	it("is put on at a caret, and taken back by a second press", () => {
		const state = selectText(
			createPageState([paragraphOf("body", "a", "one")]),
			["a", 3],
		);
		expect(readTexts(typeX(toggleBold(state)))).toEqual([
			[{ text: "one" }, { text: "x", fontWeight: "bold" }],
		]);
		expect(readTexts(typeX(toggleBold(toggleBold(state))))).toEqual(["onex"]);
	});

	it("ends the bold text the caret is at the end of", () => {
		const state = selectText(
			createPageState([
				paragraphOf("body", "a", [{ text: "one", fontWeight: "bold" }]),
			]),
			["a", 3],
		);
		expect(readTexts(typeX(toggleBold(state)))).toEqual([
			[{ text: "one", fontWeight: "bold" }, { text: "x" }],
		]);
	});

	it("goes with Enter and stays over a line break", () => {
		const state = toggleBold(
			selectText(createPageState([paragraphOf("body", "a", "one")]), ["a", 3]),
		);
		const bold = typeX(state);
		expect(
			readTexts(typeX(applyOrKeep(bold, createEnterTransaction(bold))))[1],
		).toBe("x");
		expect(
			readTexts(typeX(applyOrKeep(bold, createLineBreakTransaction(bold)))),
		).toEqual([[{ text: "one" }, { text: "x\nx", fontWeight: "bold" }]]);
	});

	it("is no link", () => {
		const state = createPageState([paragraphOf("body", "a", "one")]);
		expect(
			createStyleTransaction(state, { kind: "link", url: "https://a.b" }),
		).toBeNull();
	});
});

describe("reading the styles of the selected text", () => {
	const read = (state: EditorState) =>
		readTextStyles(readSelectedLetters(state));

	it("says none for a caret, for code and for a line break", () => {
		const state = createPageState([
			paragraphOf("body", "a", "\n"),
			paragraphOf("code", "b", "code"),
		]);
		for (const selected of [
			state,
			selectText(state, ["a", 0], ["a", 1]),
			selectText(state, ["b", 0], ["b", 4]),
		]) {
			expect(read(selected).fontWeight).toEqual({ kind: "none" });
		}
	});

	it("counts neither code nor line breaks in, and the weight of the kind", () => {
		const state = createPageState([
			paragraphOf("heading1", "a", [
				{ text: "one" },
				{ text: "\n", fontWeight: "normal" },
				{ text: "two", fontWeight: "bold" },
			]),
			paragraphOf("code", "b", "code"),
			paragraphOf("body", "c", "three"),
		]);
		expect(read(selectText(state, ["a", 0], ["b", 4])).fontWeight).toEqual({
			kind: "single",
			value: "bold",
		});
		expect(read(selectAll(state)).fontWeight).toEqual({
			kind: "mixed",
			values: ["bold", "normal"],
		});
	});

	it("says the automatic color where the file holds none or spells it out", () => {
		const state = selectAll(
			createPageState([
				paragraphOf("body", "a", [
					{ text: "one" },
					{ text: "two", fontColor: "auto" },
				]),
			]),
		);
		expect(read(state).fontColor).toEqual({ kind: "single", value: undefined });
	});
});

describe("selecting a link", () => {
	const URL = "https://example.com";
	const state = createPageState([
		paragraphOf("body", "a", [
			{ text: "to\n" },
			{ text: "the ", link: URL },
			{ text: "site", link: URL, fontWeight: "bold" },
			{ text: " x" },
		]),
	]);

	it.each([3, 5, 7, 11])("takes all of it with the caret at %i", (offset) => {
		const selected = selectText(state, ["a", offset]);
		const { selection } = applyOrKeep(
			selected,
			createLinkSelectionTransaction(selected),
		);
		expect([selection.$from.parentOffset, selection.$to.parentOffset]).toEqual([
			3, 11,
		]);
	});

	it("selects nothing beside one, and leaves a selection alone", () => {
		for (const [anchor, head] of [
			[["a", 2]],
			[["a", 13]],
			[
				["a", 4],
				["a", 6],
			],
		] as [TextPlace, TextPlace?][]) {
			expect(
				createLinkSelectionTransaction(selectText(state, anchor, head)),
			).toBeNull();
		}
	});
});

it("puts the numbers of the headings on and off, each undone by one step", () => {
	const state = createPageState([paragraphOf("heading1", "a", "one")]);
	const numbered = applyAndCheck(state, createHeadingNumbersTransaction(state));
	expect(numbered.doc.attrs.headingNumbers).toBe(true);
	undo(numbered, (transaction) => {
		expect(numbered.apply(transaction).doc.attrs.headingNumbers).toBe(false);
	});
	expect(
		applyAndCheck(numbered, createHeadingNumbersTransaction(numbered)).doc.attrs
			.headingNumbers,
	).toBe(false);
});
