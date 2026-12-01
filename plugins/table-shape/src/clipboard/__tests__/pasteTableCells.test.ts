import type { ObjectPartPasteContent, ObjectPartRange } from "@jiscribe/canvas";
import { createCanvasRegistries } from "@jiscribe/canvas";
import { TEXT_SLOT_PART_KIND } from "@jiscribe/canvas-sdk";
import {
	createEstimateTextMeasurement,
	offerTextMeasurement,
} from "@jiscribe/canvas-sdk/doc";
import { describe, expect, it, vi } from "vitest";

import { collectTableCellRange } from "../../grid/collectTableCellRange";
import { tablePlugin } from "../../plugin";
import type { TableCellDoc, TableDoc } from "../../schema/TableDoc";
import { TABLE_DOC_DEFAULTS, tableCellTextSlotId } from "../../schema/TableDoc";
import { tableToState } from "../../state/TableMapper";
import type { TableState } from "../../state/TableState";
import { copyTableCells } from "../copyTableCells";
import { pasteTableCells } from "../pasteTableCells";
import { readTableHtmlGrid } from "../readTableHtmlGrid";
import type * as ReadTableHtmlGridModule from "../readTableHtmlGrid";
import type { TableHtmlCell } from "../TableHtmlGrid";
import { TABLE_PASTE_LIMITS } from "../tablePasteLimits";

// Node has neither DOMParser nor CSS.supports: the HTML tests hand the grid
// the DOM layer would read (its own reading is the e2e's), and any color passes.
vi.mock("../readTableHtmlGrid", async (importOriginal) => {
	const actual = await importOriginal<typeof ReadTableHtmlGridModule>();
	return {
		...actual,
		readTableHtmlGrid: vi.fn(actual.readTableHtmlGrid),
		isSupportedCssColor: () => true,
	};
});

// The box is re-derived from the cells' text (see calcTableLayout.test.ts).
offerTextMeasurement(createEstimateTextMeasurement());

/** A table of `rowCount` x `columnCount` cells, each saying where it is, r1c1 filled and bold. */
const makeTable = (rowCount = 3, columnCount = 3): TableState =>
	tableToState({
		...TABLE_DOC_DEFAULTS,
		id: "t-1",
		columns: Array.from({ length: columnCount }, () => ({ width: 80 })),
		rows: Array.from({ length: rowCount }, () => ({})),
		cells: Array.from({ length: rowCount }, (_row, row) =>
			Array.from({ length: columnCount }, (_column, column): TableCellDoc =>
				row === 1 && column === 1
					? { text: "r1c1", fill: "#ff0000", fontWeight: "bold" }
					: tableCellTextSlotId(row, column),
			),
		),
	} as TableDoc);

const range = (anchorId: string, focusId = anchorId): ObjectPartRange => ({
	anchorId,
	focusId,
});

/** The pick of the given ranges, expanded the way core expands them. */
const pickOf = (table: TableState, ...ranges: ObjectPartRange[]) => ({
	ranges,
	partIds: [
		...new Set(
			ranges.flatMap((pickedRange) =>
				collectTableCellRange(table, pickedRange.anchorId, pickedRange.focusId),
			),
		),
	],
});

/** The plain text of every cell, read back as `[row][column]`. */
const readTexts = (table: TableState): unknown[][] =>
	table.rows.map((_row, row) =>
		table.columns.map(
			(_column, column) => table.text[tableCellTextSlotId(row, column)].text,
		),
	);

const pasteText = (
	table: TableState,
	text: string,
	...ranges: ObjectPartRange[]
) => pasteTableCells(table, pickOf(table, ...ranges), { text });

/** What a paste of a copy from `source` hands the kind. */
const copiedContent = (
	source: TableState,
	...ranges: ObjectPartRange[]
): ObjectPartPasteContent => {
	const content = copyTableCells(source, pickOf(source, ...ranges));
	if (content === null) {
		throw new Error("the copy was refused");
	}
	return { ...content, sourcePartKind: TEXT_SLOT_PART_KIND };
};

describe("pasteTableCells", () => {
	describe("text from elsewhere", () => {
		it("writes the block from the upper-left cell of the active range, picking what it wrote", () => {
			const table = makeTable();

			const pasted = pasteText(
				table,
				"a\tb\r\nc\td\r\n",
				range("r0c0"),
				range("r2c2", "r1c1"),
			);

			expect(readTexts(pasted!.object)).toEqual([
				["r0c0", "r0c1", "r0c2"],
				["r1c0", "a", "b"],
				["r2c0", "c", "d"],
			]);
			expect(pasted?.pickedRanges).toEqual([range("r1c1", "r2c2")]);
		});

		it("replaces the text alone, each cell keeping its fill and typography", () => {
			const table = makeTable();

			const pasted = pasteText(table, "x", range("r1c1"));

			expect(pasted?.object.text.r1c1).toEqual({
				text: "x",
				fill: "#ff0000",
				fontWeight: "bold",
			});
		});

		it("writes one value into every picked cell, across ranges, leaving the pick as it was", () => {
			const table = makeTable();

			const pasted = pasteText(
				table,
				"v\n",
				range("r0c0", "r0c1"),
				range("r2c2"),
			);

			expect(readTexts(pasted!.object)).toEqual([
				["v", "v", "r0c2"],
				["r1c0", "r1c1", "r1c2"],
				["r2c0", "r2c1", "v"],
			]);
			expect(pasted?.pickedRanges).toBeUndefined();
		});

		it("appends the rows and columns the block runs past, styled as the last ones", () => {
			const table = makeTable(2, 2);

			const pasted = pasteText(table, "a\tb\nc\td", range("r1c1"));

			expect(readTexts(pasted!.object)).toEqual([
				["r0c0", "r0c1", ""],
				["r1c0", "a", "b"],
				["", "c", "d"],
			]);
			expect(pasted?.object.text.r2c2).toEqual({
				text: "d",
				fill: "#ff0000",
				fontWeight: "bold",
			});
			expect(pasted?.pickedRanges).toEqual([range("r1c1", "r2c2")]);
		});

		it("refuses text read past the limits", () => {
			const table = makeTable();

			expect(
				pasteText(
					table,
					"x\t".repeat(TABLE_PASTE_LIMITS.columnCount),
					range("r0c0"),
				),
			).toBeNull();
		});
	});

	describe("the limits on growing", () => {
		it("refuses a paste that would grow the table past a limit", () => {
			const table = makeTable(TABLE_PASTE_LIMITS.rowCount, 2);

			expect(
				pasteText(table, "a\nb", range(tableCellTextSlotId(999, 0))),
			).toBeNull();
		});

		it("refuses one that would grow it past the cell limit alone", () => {
			const table = makeTable(201, 99);

			expect(
				pasteText(table, "a\tb", range(tableCellTextSlotId(0, 98))),
			).toBeNull();
		});

		it("lets a paste that adds nothing through a table already past them", () => {
			const table = makeTable(TABLE_PASTE_LIMITS.rowCount + 1, 1);

			expect(pasteText(table, "a\nb", range("r0c0"))?.object.rows).toHaveLength(
				TABLE_PASTE_LIMITS.rowCount + 1,
			);
		});
	});

	describe("a copy from a table", () => {
		it("pastes the cells whole, typography and fill with them", () => {
			const source = makeTable();
			const target = makeTable();

			const pasted = pasteTableCells(
				target,
				pickOf(target, range("r0c0")),
				copiedContent(source, range("r1c1", "r1c2")),
			);

			expect(pasted?.object.text.r0c0).toEqual({
				text: "r1c1",
				fill: "#ff0000",
				fontWeight: "bold",
			});
			expect(pasted?.object.text.r0c1).toEqual({ text: "r1c2" });
			expect(pasted?.pickedRanges).toEqual([range("r0c0", "r0c1")]);
		});

		it.each([
			["is no rectangle", [[{ text: "a" }], [{ text: "b" }, { text: "c" }]]],
			["holds what is no cell", [["bare text"]]],
			["is empty", []],
			[
				"carries a fill that is unsafe to inline",
				[[{ text: "a", fill: "red; background: url(x)" }]],
			],
			[
				"carries typography that is unsafe to inline",
				[[{ text: "a", fontFamily: "x; } body { color: red" }]],
			],
		])("reads the text instead of data that %s", (_label, data) => {
			const table = makeTable();

			const pasted = pasteTableCells(table, pickOf(table, range("r0c0")), {
				text: "plain",
				data,
				sourcePartKind: TEXT_SLOT_PART_KIND,
			});

			expect(pasted?.object.text.r0c0).toEqual({ text: "plain" });
		});

		it("reads the text instead of data from another kind", () => {
			const source = makeTable();
			const table = makeTable();

			const pasted = pasteTableCells(table, pickOf(table, range("r0c0")), {
				...copiedContent(source, range("r1c1")),
				sourcePartKind: "row",
			});

			expect(pasted?.object.text.r0c0).toEqual({ text: "r1c1" });
		});
	});

	describe("text from elsewhere with HTML beside it", () => {
		/** One HTML cell declaring `declarations`. */
		const htmlCell = (
			declarations: Record<string, string> = {},
		): TableHtmlCell => ({
			colSpan: 1,
			rowSpan: 1,
			declarations: [declarations],
		});

		/** Pastes `text` with HTML that the DOM layer reads as `rows`. */
		const pasteWithHtml = (
			table: TableState,
			text: string,
			rows: TableHtmlCell[][] | null,
			...ranges: ObjectPartRange[]
		) => {
			vi.mocked(readTableHtmlGrid).mockReturnValueOnce(rows);
			return pasteTableCells(table, pickOf(table, ...ranges), {
				text,
				html: "<table></table>",
			});
		};

		it("lays the HTML's formatting over each cell's own, the text coming from the text", () => {
			const table = makeTable();

			const pasted = pasteWithHtml(
				table,
				"a\tb",
				[
					[
						htmlCell({ "background-color": "#00ff00" }),
						htmlCell({ "font-style": "italic", "text-align": "right" }),
					],
				],
				range("r1c0"),
			);

			expect(pasted?.object.text.r1c0).toEqual({
				text: "a",
				fill: "#00ff00",
			});
			expect(pasted?.object.text.r1c1).toEqual({
				text: "b",
				fill: "#ff0000",
				fontWeight: "bold",
				fontStyle: "italic",
				textAlign: "right",
			});
		});

		it("lays the one cell's formatting over every picked cell", () => {
			const table = makeTable();

			const pasted = pasteWithHtml(
				table,
				"v",
				[[htmlCell({ "font-weight": "bold" })]],
				range("r0c0", "r0c1"),
				range("r2c2"),
			);

			for (const cellId of ["r0c0", "r0c1", "r2c2"]) {
				expect(pasted?.object.text[cellId]).toEqual({
					text: "v",
					fontWeight: "bold",
				});
			}
			expect(pasted?.object.text.r0c2).toEqual({ text: "r0c2" });
			expect(pasted?.pickedRanges).toBeUndefined();
		});

		it("pastes the text alone when the formatting would fail the table's own state check", () => {
			// The mocked color check takes "foo"; the state check asks the
			// browser's CSS, stubbed here to refuse it as a real one would.
			vi.stubGlobal("CSS", { supports: () => false });
			const table = makeTable();

			const pasted = pasteWithHtml(
				table,
				"a",
				[[htmlCell({ color: "foo", "font-weight": "bold" })]],
				range("r0c0"),
			);
			vi.unstubAllGlobals();

			expect(pasted?.object.text.r0c0).toEqual({ text: "a" });
		});

		it("pastes the text alone when the HTML does not match it", () => {
			const table = makeTable();

			const pasted = pasteWithHtml(
				table,
				"a\tb",
				[[htmlCell({ "background-color": "#00ff00" })]],
				range("r0c0"),
			);

			expect(pasted?.object.text.r0c0).toEqual({ text: "a" });
		});

		it("pastes the text alone when the DOM layer reads no grid", () => {
			const table = makeTable();

			const pasted = pasteWithHtml(table, "a", null, range("r0c0"));

			expect(pasted?.object.text.r0c0).toEqual({ text: "a" });
		});

		it("pastes the text alone without DOMParser (node)", () => {
			const table = makeTable();

			const pasted = pasteTableCells(table, pickOf(table, range("r0c0")), {
				text: "a",
				html: '<table><tr><td style="font-weight:bold">a</td></tr></table>',
			});

			expect(readTableHtmlGrid).toHaveReturnedWith(null);
			expect(pasted?.object.text.r0c0).toEqual({ text: "a" });
		});

		it("ignores the HTML beside a copy's data", () => {
			const source = makeTable();
			const table = makeTable();
			vi.mocked(readTableHtmlGrid).mockClear();

			const pasted = pasteTableCells(table, pickOf(table, range("r0c0")), {
				...copiedContent(source, range("r1c1")),
			});

			expect(readTableHtmlGrid).not.toHaveBeenCalled();
			expect(pasted?.object.text.r0c0).toEqual(source.text.r1c1);
		});
	});

	it("is the paste the table's cells declare, beside copyTableCells", () => {
		const registries = createCanvasRegistries({ plugins: [tablePlugin] });
		const cellKind = registries.objectPartKind.get(
			"table",
			TEXT_SLOT_PART_KIND,
		);

		expect(cellKind?.copy).toBe(copyTableCells);
		expect(cellKind?.paste).toBe(pasteTableCells);
	});
});
