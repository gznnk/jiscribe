import { describe, expect, it } from "vitest";

import { createPick } from "../../../shared/__tests__/support/createPick";
import {
	type SlotColumn,
	createSlotColumns,
} from "../../mainLines/createSlotColumns";
import type { RankSlot } from "../../mainLines/listRankSlots";
import { ColumnGroups } from "../ColumnGroups";

/**
 * Columns of one slot each, by row, reaching 10 either way and keeping 20 between them:
 * 40 from one to the next.
 */
const createRows = (
	...rows: readonly (readonly number[])[]
): { rows: SlotColumn[][]; columns: SlotColumn[] } => {
	const slots = rows.map((places, row) =>
		places.map((across): RankSlot => ({
			row,
			across,
			reachBefore: 10,
			reachAfter: 10,
			spacing: 20,
		})),
	);
	const { columns, columnBySlot } = createSlotColumns(slots, []);
	return {
		rows: slots.map((row) =>
			row.map((slot) => columnBySlot.get(slot) as SlotColumn),
		),
		columns,
	};
};

const placesOf = (rows: readonly SlotColumn[][], groups: ColumnGroups) => {
	const acrossByColumn = groups.place();
	return rows.map((row) => row.map((column) => acrossByColumn.get(column)));
};

describe("ColumnGroups", () => {
	it("leaves every column where it stands with nothing joined", () => {
		const { rows, columns } = createRows([0, 40, 300], [7]);

		expect(placesOf(rows, new ColumnGroups(columns, () => Infinity))).toEqual([
			[0, 40, 300],
			[7],
		]);
	});

	it("sets two joined columns the distance apart, each as far from where it stood", () => {
		const { rows, columns } = createRows([0], [30]);
		const groups = new ColumnGroups(columns, () => 15);

		expect(groups.join(rows[0][0], rows[1][0], 10)).toBe(true);
		expect(placesOf(rows, groups)).toEqual([[10], [20]]);
	});

	it("pushes on what stands in the way, by no more than the gap", () => {
		const { rows, columns } = createRows([0, 45, 300], [30]);
		const groups = new ColumnGroups(columns, () => 100);

		expect(groups.join(rows[0][0], rows[1][0], 0)).toBe(true);
		const [[first, second, third], [joined]] = placesOf(rows, groups);
		expect(joined).toBe(first);
		expect((second as number) - (first as number)).toBeCloseTo(40, 9);
		expect(third).toBe(300);
	});

	it.each([
		["one of the two", 14, Infinity],
		["one that is pushed", 35, 14],
	])(
		"refuses a join that would move %s past its reach, and changes nothing",
		(_, reach, neighbourReach) => {
			// `other` can come 35 of the 60 to `slot`, which then goes 25 with its neighbour.
			const { rows, columns } = createRows([0, 40], [60]);
			const [[slot, neighbour], [other]] = rows;
			const reaches = new Map([
				[slot, 30],
				[neighbour, neighbourReach],
				[other, reach],
			]);
			const groups = new ColumnGroups(
				columns,
				(asked) => reaches.get(asked) as number,
			);

			expect(groups.join(slot, other, 0)).toBe(false);
			expect(placesOf(rows, groups)).toEqual([[0, 40], [60]]);
			// What the refused join would have pushed can still go as far as before.
			expect(groups.join(neighbour, other, 20)).toBe(true);
		},
	);

	it("refuses to join columns that stand the other way round on another row", () => {
		const { rows, columns } = createRows([0, 40], [0, 40]);
		const groups = new ColumnGroups(columns, () => 1000);

		expect(groups.join(rows[0][0], rows[1][1], 0)).toBe(true);
		expect(groups.join(rows[0][1], rows[1][0], 0)).toBe(false);
	});

	it("refuses a join that would put a group before and after another, slack or not", () => {
		// The second of the upper row and the first of the lower would hold the other two,
		// 100 apart as they are, from both sides, though every gap is kept.
		const { rows, columns } = createRows([0, 100], [0, 100]);
		const groups = new ColumnGroups(columns, () => 1000);

		expect(groups.join(rows[0][0], rows[1][1], 100)).toBe(true);
		expect(groups.join(rows[0][1], rows[1][0], -100)).toBe(false);
		expect(placesOf(rows, groups)).toEqual([
			[0, 100],
			[0, 100],
		]);
	});

	it("refuses to join two columns of a row nearer than their gap, not further", () => {
		const { rows, columns } = createRows([0, 40]);

		expect(
			new ColumnGroups(columns, () => 1000).join(rows[0][0], rows[0][1], 39),
		).toBe(false);
		expect(
			new ColumnGroups(columns, () => 1000).join(rows[0][0], rows[0][1], 41),
		).toBe(true);
	});

	it("keeps every gap, reach and joined distance, whatever is joined", () => {
		for (let seed = 0; seed < 40; seed += 1) {
			const pick = createPick(seed);
			const { rows, columns } = createRows(
				...Array.from({ length: 5 }, () => {
					let across = pick(80);
					return Array.from(
						{ length: 1 + pick(6) },
						() => (across += 40 + pick(60)),
					);
				}),
			);
			const reaches = new Map(
				columns.map((column) => [
					column,
					pick(4) === 0 ? Infinity : 20 + pick(60),
				]),
			);
			const reachOf = (column: SlotColumn) => reaches.get(column) as number;
			const groups = new ColumnGroups(columns, reachOf);
			const joins = Array.from({ length: 30 }, () => {
				const [base, column] = [0, 0].map(() => columns[pick(columns.length)]);
				return {
					base,
					column,
					// Near what it is, so that most can be joined.
					distance: column.across - base.across + pick(30) - 15,
				};
			}).filter(
				({ base, column, distance }) =>
					base !== column && groups.join(base, column, distance),
			);
			const acrossByColumn = groups.place();
			const acrossOf = (column: SlotColumn) =>
				acrossByColumn.get(column) as number;

			expect(joins.length).toBeGreaterThan(0);
			for (const row of rows) {
				row.slice(1).forEach((column, index) => {
					expect(acrossOf(column) - acrossOf(row[index])).toBeGreaterThan(
						40 - 1e-6,
					);
				});
			}
			for (const column of columns) {
				expect(Math.abs(acrossOf(column) - column.across)).toBeLessThan(
					reachOf(column) + 1e-6,
				);
			}
		}
	});
});
