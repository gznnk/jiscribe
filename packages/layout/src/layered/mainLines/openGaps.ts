import type { SlotColumn } from "./createSlotColumns";
import { solveSeparation } from "../../shared/solveSeparation";

/**
 * Moves the columns apart to their gaps, each as little from where it stands as that
 * takes.
 *
 * @param columns - Every column, each after those standing before it on some row; their
 *   `across` is changed in place
 * @returns How far each column was moved
 */
export const openGaps = (
	columns: readonly SlotColumn[],
): ReadonlyMap<SlotColumn, number> => {
	const indexByColumn = new Map(
		columns.map((column, index) => [column, index] as const),
	);
	const solved = solveSeparation(
		columns.map(({ across }) => ({
			desired: across,
			isFixed: false,
			low: -Infinity,
			high: Infinity,
		})),
		columns.flatMap(({ after }, left) =>
			[...after].map(([column, gap]) => ({
				left,
				right: indexByColumn.get(column) as number,
				gap,
			})),
		),
	);
	return new Map(
		columns.map((column, index) => {
			const move = solved[index] - column.across;
			column.across = solved[index];
			return [column, move] as const;
		}),
	);
};
