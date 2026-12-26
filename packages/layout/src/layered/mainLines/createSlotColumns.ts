import { calcMedian } from "./calcMedian";
import type { RankSlot, RankSlots } from "./listRankSlots";
import { orderTopologically } from "../../shared/orderTopologically";

/**
 * Slots of neighbouring rows that stand on one line across the ranks and move as one:
 * a single slot on each row from its first to its last.
 */
export type SlotColumn = {
	/** Where it stands across the ranks, in px. */
	across: number;
	/** How far in px it reaches from there toward the rows' start, by the slot reaching furthest. */
	reachBefore: number;
	/** The columns next to it toward the start of some row, each with the least px between the two. */
	before: Map<SlotColumn, number>;
	/** The columns next to it toward the end of some row, likewise. */
	after: Map<SlotColumn, number>;
};

/** Two slots of neighbouring rows to put in one column, the earlier row's first. */
export type SlotPair = readonly [RankSlot, RankSlot];

/**
 * The pairs that can be joined, each decided against the ones before it: a slot is
 * joined to one slot of a row at most, and no two joins between the same rows cross.
 * Columns made of them never cross either, so one stands before another on every row
 * both are on, and no ring of columns each before the next can come about.
 */
const pickJoins = (
	rows: RankSlots["rows"],
	pairs: readonly SlotPair[],
): SlotPair[] => {
	const placeInRow = new Map(
		rows.flatMap((row) => row.map((slot, place) => [slot, place] as const)),
	);
	const placeOf = (slot: RankSlot): number => placeInRow.get(slot) as number;
	// The joins from each row to the next, in the order of their slots, which is the
	// same on both rows.
	const joinsByRow = rows.map((): SlotPair[] => []);
	for (const pair of pairs) {
		const [earlier, later] = pair;
		const joins = joinsByRow[earlier.row];
		let index = 0;
		let end = joins.length;
		while (index < end) {
			const middle = (index + end) >> 1;
			if (placeOf(joins[middle][0]) < placeOf(earlier)) {
				index = middle + 1;
			} else {
				end = middle;
			}
		}
		const isClearOfPrevious =
			index === 0 || placeOf(joins[index - 1][1]) < placeOf(later);
		const isClearOfNext =
			index === joins.length ||
			(joins[index][0] !== earlier &&
				placeOf(joins[index][1]) > placeOf(later));
		if (isClearOfPrevious && isClearOfNext) {
			joins.splice(index, 0, pair);
		}
	}
	return joinsByRow.flat();
};

/**
 * Joins the slots of a drawing into columns and works out the room they have to keep.
 *
 * @param rows - Every slot, by row and in the row's order (see RankSlots.rows)
 * @param pairs - The slots to put in one column, the most wanted first; a pair that
 *   cannot be joined beside those before it is passed over (see pickJoins)
 * @returns `columns`, each standing where the middle one of its slots does and each
 *   after every column that stands before it on some row, and the column of each slot.
 *   Nothing is moved to its gaps yet, which columns of several slots may not keep (see
 *   openGaps)
 */
export const createSlotColumns = (
	rows: RankSlots["rows"],
	pairs: readonly SlotPair[],
): {
	columns: SlotColumn[];
	columnBySlot: ReadonlyMap<RankSlot, SlotColumn>;
} => {
	const nextInColumn = new Map(pickJoins(rows, pairs));
	const columns: SlotColumn[] = [];
	const columnBySlot = new Map<RankSlot, SlotColumn>();
	for (const firstSlot of rows.flat()) {
		if (columnBySlot.has(firstSlot)) {
			continue;
		}
		const slots: RankSlot[] = [];
		let slot: RankSlot | undefined = firstSlot;
		while (slot !== undefined) {
			slots.push(slot);
			slot = nextInColumn.get(slot);
		}
		const column: SlotColumn = {
			across: calcMedian(slots.map(({ across }) => across)),
			reachBefore: Math.max(...slots.map(({ reachBefore }) => reachBefore)),
			before: new Map(),
			after: new Map(),
		};
		columns.push(column);
		for (const slotOfColumn of slots) {
			columnBySlot.set(slotOfColumn, column);
		}
	}
	for (const row of rows) {
		row.slice(1).forEach((slot, index) => {
			const previous = row[index];
			const column = columnBySlot.get(slot) as SlotColumn;
			const previousColumn = columnBySlot.get(previous) as SlotColumn;
			const gap = Math.max(
				previous.reachAfter +
					slot.reachBefore +
					(previous.spacing + slot.spacing) / 2,
				column.before.get(previousColumn) ?? 0,
			);
			column.before.set(previousColumn, gap);
			previousColumn.after.set(column, gap);
		});
	}
	const indexByColumn = new Map(
		columns.map((column, index) => [column, index] as const),
	);
	const order = orderTopologically(
		columns.length,
		columns.flatMap(({ after }, index) =>
			[...after.keys()].map(
				(column) => [index, indexByColumn.get(column) as number] as const,
			),
		),
	);
	return { columns: order.map((index) => columns[index]), columnBySlot };
};
