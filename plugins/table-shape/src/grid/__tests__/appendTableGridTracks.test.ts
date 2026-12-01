import { describe, expect, it } from "vitest";

import type { TableCell } from "../../schema/TableDoc";
import { appendTableGridTracks } from "../appendTableGridTracks";
import { insertTableGridTrack } from "../insertTableGridTrack";
import type { TableGrid } from "../TableGrid";

/** A 2x2 grid whose last row and last column are styled apart from the rest. */
const GRID: TableGrid = {
	columns: [{ width: 80 }, { width: 120 }],
	rows: [{ height: 40 }, { height: 60 }],
	text: {
		r0c0: { text: "a" },
		r0c1: { text: "b", fill: "#00ff00" },
		r1c0: { text: "c", fontWeight: "bold" },
		r1c1: { text: "d", fill: "#ff0000", textAlign: "left" },
	} satisfies Record<string, TableCell>,
};

/** The same growth one track at a time, as table_fill_cells used to grow. */
const appendOneByOne = (
	grid: TableGrid,
	addedRowCount: number,
	addedColumnCount: number,
): TableGrid => {
	let grown = grid;
	for (let index = 0; index < addedRowCount; index++) {
		grown = insertTableGridTrack(grown, "row", grown.rows.length);
	}
	for (let index = 0; index < addedColumnCount; index++) {
		grown = insertTableGridTrack(grown, "column", grown.columns.length);
	}
	return grown;
};

describe("appendTableGridTracks", () => {
	it.each([
		[3, 0],
		[0, 2],
		[2, 3],
	])(
		"appends %i rows and %i columns as inserting them one at a time at the end would",
		(addedRowCount, addedColumnCount) => {
			expect(
				appendTableGridTracks(GRID, addedRowCount, addedColumnCount),
			).toEqual(appendOneByOne(GRID, addedRowCount, addedColumnCount));
		},
	);

	it("styles a cell new in both row and column as the last cell, keeping the old cells", () => {
		const grown = appendTableGridTracks(GRID, 1, 1);

		expect(grown.text.r2c2).toEqual({
			text: "",
			fill: "#ff0000",
			textAlign: "left",
		});
		expect(grown.text.r2c0).toEqual({ text: "", fontWeight: "bold" });
		expect(grown.text.r0c2).toEqual({ text: "", fill: "#00ff00" });
		expect(grown.text.r1c1).toBe(GRID.text.r1c1);
		expect(grown.rows[2]).toEqual({ height: 60 });
		expect(grown.columns[2]).toEqual({ width: 120 });
	});

	it("gives the grid back untouched when nothing is appended", () => {
		expect(appendTableGridTracks(GRID, 0, -2)).toBe(GRID);
	});

	it("appends along one axis when the other count is negative", () => {
		const grown = appendTableGridTracks(GRID, -1, 1);

		expect(grown.rows).toHaveLength(2);
		expect(grown.columns).toHaveLength(3);
	});
});
