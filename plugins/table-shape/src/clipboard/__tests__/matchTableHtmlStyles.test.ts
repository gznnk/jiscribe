import { describe, expect, it } from "vitest";

import {
	expandTableHtmlGrid,
	matchTableHtmlStyles,
} from "../matchTableHtmlStyles";
import type { CssDeclarations, TableHtmlCell } from "../TableHtmlGrid";
import { TABLE_PASTE_LIMITS } from "../tablePasteLimits";

const anyColor = () => true;

/** A cell spanning one position, filled with `fill` when given. */
const cell = (
	fill?: string,
	spans?: Partial<TableHtmlCell>,
): TableHtmlCell => ({
	colSpan: 1,
	rowSpan: 1,
	declarations: fill === undefined ? [] : [{ "background-color": fill }],
	...spans,
});

const BOLD: CssDeclarations = { "font-weight": "bold" };

describe("matchTableHtmlStyles", () => {
	it("gives each text cell the formatting of the HTML cell at its position", () => {
		expect(
			matchTableHtmlStyles(
				[
					[cell("#ff0000"), cell()],
					[cell(), { ...cell(), declarations: [BOLD] }],
				],
				[
					["a", "b"],
					["c", "d"],
				],
				anyColor,
			),
		).toEqual([
			[{ fill: "#ff0000" }, {}],
			[{}, { fontWeight: "bold" }],
		]);
	});

	it("gives a spanning cell's formatting to its upper-left position alone", () => {
		expect(
			matchTableHtmlStyles(
				[
					[cell("#ff0000", { colSpan: 2, rowSpan: 2 }), cell("#00ff00")],
					[cell("#0000ff")],
				],
				[
					["a", "", "b"],
					["", "", "c"],
				],
				anyColor,
			),
		).toEqual([
			[{ fill: "#ff0000" }, {}, { fill: "#00ff00" }],
			[{}, {}, { fill: "#0000ff" }],
		]);
	});

	it("gives up on a different number of rows", () => {
		expect(
			matchTableHtmlStyles([[cell("#ff0000")]], [["a"], ["b"]], anyColor),
		).toBeNull();
	});

	it("gives up on a different number of columns", () => {
		expect(
			matchTableHtmlStyles(
				[[cell("#ff0000"), cell(), cell()]],
				[["a", "b"]],
				anyColor,
			),
		).toBeNull();
	});

	it("reads a short row of text from the left, leaving the HTML past its end", () => {
		expect(
			matchTableHtmlStyles(
				[
					[cell("#ff0000"), cell("#00ff00")],
					[cell("#0000ff"), cell("#ffff00")],
				],
				[["a", "b"], ["c"]],
				anyColor,
			),
		).toEqual([
			[{ fill: "#ff0000" }, { fill: "#00ff00" }],
			[{ fill: "#0000ff" }],
		]);
	});

	it("takes nothing for a text cell with no HTML position", () => {
		expect(
			matchTableHtmlStyles(
				[[cell("#ff0000"), cell()], [cell("#0000ff")]],
				[
					["a", "b"],
					["c", "d"],
				],
				anyColor,
			),
		).toEqual([
			[{ fill: "#ff0000" }, {}],
			[{ fill: "#0000ff" }, {}],
		]);
	});
});

describe("expandTableHtmlGrid", () => {
	it("moves a cell right past a position a span from above holds", () => {
		expect(
			expandTableHtmlGrid([
				[cell("#ff0000", { rowSpan: 2 }), cell()],
				[cell("#0000ff"), cell()],
			]),
		).toEqual([
			[[{ "background-color": "#ff0000" }], []],
			[null, [{ "background-color": "#0000ff" }], []],
		]);
	});

	it("runs a rowspan of 0, or one past the end, to the last row", () => {
		expect(
			expandTableHtmlGrid([
				[cell("#ff0000", { rowSpan: 0 }), cell("#00ff00", { rowSpan: 9 })],
				[],
			]),
		).toEqual([
			[
				[{ "background-color": "#ff0000" }],
				[{ "background-color": "#00ff00" }],
			],
			[null, null],
		]);
	});

	it("gives up on more rows than the limit", () => {
		expect(
			expandTableHtmlGrid(
				Array.from({ length: TABLE_PASTE_LIMITS.rowCount + 1 }, () => [cell()]),
			),
		).toBeNull();
	});

	it("gives up on columns past the limit once a colspan is expanded", () => {
		expect(
			expandTableHtmlGrid([
				[cell(), cell(undefined, { colSpan: TABLE_PASTE_LIMITS.columnCount })],
			]),
		).toBeNull();
	});

	it("gives up on a row a span from above pushes past the column limit", () => {
		const columnCount = TABLE_PASTE_LIMITS.columnCount;
		expect(
			expandTableHtmlGrid([
				[cell(undefined, { rowSpan: 2 })],
				Array.from({ length: columnCount }, () => cell()),
			]),
		).toBeNull();
	});

	it("gives up on more positions than the limit once rowspans are expanded", () => {
		const rowCount = TABLE_PASTE_LIMITS.rowCount;
		const columnCount = Math.floor(TABLE_PASTE_LIMITS.cellCount / rowCount) + 1;
		expect(
			expandTableHtmlGrid([
				Array.from({ length: columnCount }, () =>
					cell(undefined, { rowSpan: rowCount }),
				),
				...Array.from({ length: rowCount - 1 }, () => []),
			]),
		).toBeNull();
	});

	// Overlapping spans lay out within the limits (1000 x 20), yet cover more
	// positions than them between them: the count before laying out refuses it.
	it("gives up before laying out on spans covering more positions than the limit", () => {
		const rowCount = TABLE_PASTE_LIMITS.rowCount;
		const columnCount = TABLE_PASTE_LIMITS.cellCount / rowCount;
		expect(
			expandTableHtmlGrid([
				[
					cell(),
					cell(undefined, { colSpan: columnCount - 1, rowSpan: rowCount }),
				],
				[cell(undefined, { colSpan: columnCount, rowSpan: rowCount - 1 })],
				...Array.from({ length: rowCount - 2 }, () => []),
			]),
		).toBeNull();
	});

	it("keeps a grid exactly at the limits", () => {
		const columnCount = TABLE_PASTE_LIMITS.columnCount;
		expect(
			expandTableHtmlGrid([
				Array.from({ length: columnCount }, () => cell()),
			])?.[0],
		).toHaveLength(columnCount);
	});
});
