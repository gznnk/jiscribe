import type { SlotColumn } from "./createSlotColumns";
import { groupCycles } from "./groupCycles";

/**
 * The columns that move together, each group after all that stand before it: those of a
 * part, and of every part that stands before it on one row and after it on another,
 * directly or by way of others. The sides of a container standing between them are in
 * their group; any other side is in one of its own.
 */
const groupColumns = (
	columns: readonly SlotColumn[],
	partIndexByColumn: ReadonlyMap<SlotColumn, number>,
	partCount: number,
): SlotColumn[][] => {
	let count = partCount;
	const nodeByColumn = new Map(
		columns.map((column) => {
			const partIndex = partIndexByColumn.get(column);
			if (partIndex !== undefined) {
				return [column, partIndex] as const;
			}
			count += 1;
			return [column, count - 1] as const;
		}),
	);
	const nodeOf = (column: SlotColumn): number =>
		nodeByColumn.get(column) as number;
	const groups = groupCycles(
		count,
		columns.flatMap((column) =>
			[...column.before.keys()].map(
				(previous) => [nodeOf(previous), nodeOf(column)] as const,
			),
		),
	);
	const groupIndexByNode = new Map(
		groups.flatMap((nodes, index) =>
			nodes.map((node) => [node, index] as const),
		),
	);
	const columnsByGroup = groups.map((): SlotColumn[] => []);
	for (const column of columns) {
		columnsByGroup[groupIndexByNode.get(nodeOf(column)) as number].push(column);
	}
	return columnsByGroup;
};

/** Columns that move together. */
type ColumnGroup = {
	columns: readonly SlotColumn[];
	/** How far they may move at most, in px. */
	mostMove: number;
};

/**
 * Moves groups of columns toward one end of the rows, each up to what stands on that side
 * of it; one held by nothing there stays. The containers' sides among them stay too, but
 * hold a group only where they cannot follow what they hold.
 *
 * @param sign - -1 toward the rows' start, 1 toward their end
 * @param groups - Each after all that stand on that side of it, its columns likewise
 * @param calcLimit - The furthest a column can stand whatever is beside it, as its place
 *   times `sign`
 * @returns How far each group was moved, in px
 */
const moveGroups = (
	sign: -1 | 1,
	groups: readonly ColumnGroup[],
	isContainerSide: (column: SlotColumn) => boolean,
	calcLimit: (column: SlotColumn) => number,
): number[] => {
	// Of the columns looked at so far; that of a part's column is where it now stands.
	const limits = new Map<SlotColumn, number>();
	const calcLimitBesideOthers = (column: SlotColumn): number => {
		let limit = calcLimit(column);
		for (const [neighbour, gap] of sign < 0 ? column.before : column.after) {
			// The only ones not known are of its own group, which hold it nowhere.
			limit = Math.min(limit, (limits.get(neighbour) ?? Infinity) - gap);
		}
		return limit;
	};
	return groups.map(({ columns, mostMove }) => {
		let room = Infinity;
		for (const column of columns) {
			const limit = calcLimitBesideOthers(column);
			if (isContainerSide(column)) {
				limits.set(column, limit);
			} else {
				room = Math.min(room, limit - sign * column.across);
			}
		}
		const move = room === Infinity ? 0 : Math.max(0, Math.min(room, mostMove));
		for (const column of columns) {
			if (isContainerSide(column)) {
				// The groups to come are held by those it follows in its own group too.
				limits.set(column, calcLimitBesideOthers(column));
			} else {
				column.across += sign * move;
				limits.set(column, sign * column.across);
			}
		}
		return move;
	});
};

/**
 * Closes the connected parts of the drawing up to each other, so that the room a part
 * gave up when it was straightened is not left between it and the next. Changes their
 * columns' `across` in place.
 *
 * Every part keeps its shape. Parts that stand before each other, on different rows or by
 * way of others, move as one, or one of them would leave the rest behind. Each moves
 * toward the rows' start, up to what stands before it or to where the drawing starts;
 * then, the last first, back as far as what stands after it did not follow, or it would
 * leave that behind for nothing. The containers' sides stay, for the caller to close in
 * on what they hold; until then a part may stand past them.
 *
 * @param columns - Every column, each after those standing before it on some row; the
 *   drawing starts where the first of them does, so the containers' sides are to stand
 *   close to what they hold
 * @param parts - The columns of each part; one in none of them is a container's side
 */
export const closeUpParts = (
	columns: readonly SlotColumn[],
	parts: readonly ReadonlySet<SlotColumn>[],
): void => {
	const partIndexByColumn = new Map(
		parts.flatMap((part, index) =>
			[...part].map((column) => [column, index] as const),
		),
	);
	const isContainerSide = (column: SlotColumn): boolean =>
		!partIndexByColumn.has(column);
	const groups = groupColumns(columns, partIndexByColumn, parts.length);
	const drawingStart = columns.reduce(
		(start, { across, reachBefore }) => Math.min(start, across - reachBefore),
		Infinity,
	);
	const moves = moveGroups(
		-1,
		groups.map((group) => ({ columns: group, mostMove: Infinity })),
		isContainerSide,
		({ reachBefore }) => -(drawingStart + reachBefore),
	);
	moveGroups(
		1,
		groups
			.map((group, index) => ({
				columns: [...group].reverse(),
				mostMove: moves[index],
			}))
			.reverse(),
		isContainerSide,
		() => Infinity,
	);
};
