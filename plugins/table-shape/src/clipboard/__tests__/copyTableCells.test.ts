import { describe, expect, it } from "vitest";

import type { TableCell } from "../../schema/TableDoc";
import type { TableState } from "../../state/TableState";
import { copyTableCells } from "../copyTableCells";

/** A 2x3 table, one cell styled per range and one filled. */
const TABLE = {
	id: "t-1",
	type: "table",
	columns: [{ width: 80 }, { width: 80 }, { width: 80 }],
	rows: [{}, {}],
	text: {
		r0c0: { text: "a" },
		r0c1: { text: [{ text: "bo", fontWeight: "bold" }, { text: "ld" }] },
		r0c2: { text: "c" },
		r1c0: { text: "two\nlines" },
		r1c1: { text: "x", fill: "#ff0000" },
		r1c2: { text: 'say "hi"' },
	} satisfies Record<string, TableCell>,
} as unknown as TableState;

const range = (anchorId: string, focusId: string) => ({ anchorId, focusId });

describe("copyTableCells", () => {
	it("copies the rectangle as tab-separated plain text and as the cells themselves", () => {
		const content = copyTableCells(TABLE, {
			ranges: [range("r1c2", "r0c1")],
			partIds: ["r0c1", "r0c2", "r1c1", "r1c2"],
		});

		expect(content).toEqual({
			text: 'bold\tc\nx\t"say ""hi"""',
			data: [
				[TABLE.text.r0c1, TABLE.text.r0c2],
				[TABLE.text.r1c1, TABLE.text.r1c2],
			],
			html: expect.any(String),
		});
	});

	it("quotes a cell holding a line break", () => {
		expect(
			copyTableCells(TABLE, {
				ranges: [range("r1c0", "r1c0")],
				partIds: ["r1c0"],
			})?.text,
		).toBe('"two\nlines"');
	});

	it("puts data on the clipboard that comes through JSON unchanged", () => {
		const content = copyTableCells(TABLE, {
			ranges: [range("r0c0", "r1c2")],
			partIds: ["r0c0", "r0c1", "r0c2", "r1c0", "r1c1", "r1c2"],
		});

		expect(JSON.parse(JSON.stringify(content?.data))).toEqual(content?.data);
	});

	it("refuses a pick of several ranges", () => {
		expect(
			copyTableCells(TABLE, {
				ranges: [range("r0c0", "r0c0"), range("r1c1", "r1c1")],
				partIds: ["r0c0", "r1c1"],
			}),
		).toBeNull();
	});

	it("puts the rectangle on the clipboard as an HTML table too", () => {
		expect(
			copyTableCells(TABLE, {
				ranges: [range("r0c1", "r1c1")],
				partIds: ["r0c1", "r1c1"],
			})?.html,
		).toBe(
			'<meta charset="utf-8"><table>' +
				'<tr><td><span style="font-weight:bold">bo</span>ld</td></tr>' +
				'<tr><td style="background-color:#ff0000">x</td></tr>' +
				"</table>",
		);
	});
});
