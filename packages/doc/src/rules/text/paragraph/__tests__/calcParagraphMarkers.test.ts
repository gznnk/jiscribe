import { describe, expect, it } from "vitest";

import type {
	ParagraphDoc,
	ParagraphKind,
} from "../../../../model/objects/primitives/ParagraphDoc";
import { calcParagraphMarkers } from "../calcParagraphMarkers";

type Block = Pick<ParagraphDoc, "kind" | "listLevel"> | null;

const numbered = (listLevel?: number): Block => ({
	kind: "numbered",
	listLevel,
});
const bullet = (listLevel?: number): Block => ({ kind: "bullet", listLevel });
const block = (kind: ParagraphKind): Block => ({ kind });

const listMarkersOf = (...blocks: Block[]) =>
	calcParagraphMarkers(blocks, false);

const headingMarkersOf = (...kinds: ParagraphKind[]) =>
	calcParagraphMarkers(kinds.map(block), true);

describe("calcParagraphMarkers: a list", () => {
	it("marks a bulleted item by its level, starting over every third one", () => {
		expect(
			listMarkersOf(bullet(), bullet(1), bullet(2), bullet(3), bullet(8)),
		).toEqual(["•", "◦", "▪", "•", "▪"]);
	});

	it("numbers the items of each level on their own, spelled by the level", () => {
		expect(
			listMarkersOf(
				numbered(),
				numbered(1),
				numbered(1),
				numbered(2),
				numbered(2),
				numbered(3),
				numbered(4),
				numbered(5),
			),
		).toEqual(["1.", "a.", "b.", "i.", "ii.", "1.", "a.", "i."]);
	});

	it("letters the 27th item aa, the way the columns of a spreadsheet are", () => {
		const markers = listMarkersOf(
			...Array.from({ length: 703 }, () => numbered(1)),
		);
		expect(markers[0]).toBe("a.");
		expect(markers[25]).toBe("z.");
		expect(markers[26]).toBe("aa.");
		expect(markers[51]).toBe("az.");
		expect(markers[52]).toBe("ba.");
		expect(markers[701]).toBe("zz.");
		expect(markers[702]).toBe("aaa.");
	});

	it("spells the third level in lower-case roman numerals", () => {
		const markers = listMarkersOf(
			...Array.from({ length: 1994 }, () => numbered(2)),
		);
		expect(markers.slice(0, 10)).toEqual([
			"i.",
			"ii.",
			"iii.",
			"iv.",
			"v.",
			"vi.",
			"vii.",
			"viii.",
			"ix.",
			"x.",
		]);
		expect(markers[39]).toBe("xl.");
		expect(markers[1993]).toBe("mcmxciv.");
	});

	it("goes on across deeper items, bulleted or numbered", () => {
		expect(
			listMarkersOf(numbered(), numbered(1), bullet(1), bullet(2), numbered()),
		).toEqual(["1.", "a.", "◦", "▪", "2."]);
	});

	it.each<[string, Block]>([
		["running text", block("body")],
		["a paragraph saying no kind", {}],
		["a heading", block("heading2")],
		["a quote", block("quote")],
		["a block of code", block("code")],
		["a block of an unknown type", null],
	])("starts again after %s", (_, between) => {
		expect(listMarkersOf(numbered(), numbered(), between, numbered())).toEqual([
			"1.",
			"2.",
			null,
			"1.",
		]);
	});

	it("starts again after an item of a shallower level, numbered or bulleted", () => {
		expect(
			listMarkersOf(
				numbered(),
				numbered(1),
				numbered(1),
				numbered(),
				numbered(1),
				bullet(),
				numbered(1),
			),
		).toEqual(["1.", "a.", "b.", "2.", "a.", "•", "a."]);
	});

	it("starts again after a bulleted item of the same level", () => {
		expect(listMarkersOf(numbered(), numbered(), bullet(), numbered())).toEqual(
			["1.", "2.", "•", "1."],
		);
	});

	it("numbers an item whose shallower levels hold none", () => {
		expect(listMarkersOf(numbered(2), numbered(1), numbered())).toEqual([
			"i.",
			"a.",
			"1.",
		]);
	});

	it("reads no level on a paragraph that is no list item", () => {
		expect(
			listMarkersOf(numbered(), { kind: "body", listLevel: 1 }, numbered()),
		).toEqual(["1.", null, "1."]);
	});
});

describe("calcParagraphMarkers: the headings", () => {
	it("counts the three levels, each starting over under the one above", () => {
		expect(
			headingMarkersOf(
				"heading1",
				"heading2",
				"heading2",
				"heading3",
				"heading3",
				"heading1",
				"heading2",
				"heading3",
			),
		).toEqual(["1.", "1.1", "1.2", "1.2.1", "1.2.2", "2.", "2.1", "2.1.1"]);
	});

	it("counts a level that has no heading as 0", () => {
		expect(headingMarkersOf("heading2", "heading3", "heading1")).toEqual([
			"0.1",
			"0.1.1",
			"1.",
		]);
		expect(headingMarkersOf("heading1", "heading3")).toEqual(["1.", "1.0.1"]);
	});

	it("neither numbers nor counts the title, and passes over what is between two headings", () => {
		expect(
			headingMarkersOf("title", "heading1", "body", "title", "heading1"),
		).toEqual([null, "1.", null, null, "2."]);
		expect(
			calcParagraphMarkers([block("heading1"), null, block("heading1")], true),
		).toEqual(["1.", null, "2."]);
	});

	it("numbers none where the page does not ask for it, the lists as they are", () => {
		expect(
			calcParagraphMarkers(
				[block("heading1"), numbered(), block("heading2"), bullet()],
				false,
			),
		).toEqual([null, "1.", null, "•"]);
		expect(
			calcParagraphMarkers(
				[block("heading1"), numbered(), block("heading2"), bullet()],
				true,
			),
		).toEqual(["1.", "1.", "1.1", "•"]);
	});
});

describe("calcParagraphMarkers", () => {
	it("answers with an entry for every block, none for a page without any", () => {
		expect(calcParagraphMarkers([], true)).toEqual([]);
		expect(calcParagraphMarkers([null, {}], true)).toEqual([null, null]);
	});
});
