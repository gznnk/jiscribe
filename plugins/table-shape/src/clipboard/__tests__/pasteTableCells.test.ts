import type { ObjectPartPasteContent, ObjectPartRange } from "@jiscribe/canvas";
import { createCanvasRegistries } from "@jiscribe/canvas";
import { TEXT_SLOT_PART_KIND } from "@jiscribe/canvas-sdk";
import {
	createEstimateTextMeasurement,
	offerTextMeasurement,
} from "@jiscribe/canvas-sdk/doc";
import { describe, expect, it } from "vitest";

import { collectTableCellRange } from "../../grid/collectTableCellRange";
import { tablePlugin } from "../../plugin";
import type { TableCellDoc, TableDoc } from "../../schema/TableDoc";
import { TABLE_DOC_DEFAULTS, tableCellTextSlotId } from "../../schema/TableDoc";
import { tableToState } from "../../state/TableMapper";
import type { TableState } from "../../state/TableState";
import { copyTableCells } from "../copyTableCells";
import { pasteTableCells } from "../pasteTableCells";
import { TABLE_PASTE_LIMITS } from "../tablePasteLimits";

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
