import { isAtLeast } from "../../shared/coordinate";
import { orderTopologically } from "../../shared/orderTopologically";
import { solveSeparation } from "../../shared/solveSeparation";
import type { SlotColumn } from "../mainLines/createSlotColumns";

/** Columns that keep their places toward each other and move as one. */
type ColumnGroup = {
	/** Where each column stands across the ranks, in px, while the group is not moved. */
	acrossByColumn: ReadonlyMap<SlotColumn, number>;
	/**
	 * The least px the group can be moved by with each of its columns, and of those pushed
	 * along by the gaps, within its reach.
	 */
	low: number;
	/** The greatest, likewise. */
	high: number;
};

/**
 * The columns of a drawing in groups, joined as long as every gap can be kept with no
 * column moved past its reach. Whether it can is read off how far each group can still be
 * moved, and no two groups ever stand before each other, which place() relies on.
 */
export class ColumnGroups {
	private readonly groupByColumn: Map<SlotColumn, ColumnGroup>;

	/**
	 * Every column in a group of its own.
	 *
	 * @param columns - Every column, as createSlotColumns returns them, each standing at
	 *   its gaps or further from those beside it (see openGaps)
	 * @param calcReach - How far in px a column may be moved either way from where it
	 *   stands; Infinity for one that may go anywhere
	 */
	constructor(
		columns: readonly SlotColumn[],
		calcReach: (column: SlotColumn) => number,
	) {
		this.groupByColumn = new Map(
			columns.map((column) => {
				const reach = calcReach(column);
				return [
					column,
					{
						acrossByColumn: new Map([[column, column.across]]),
						low: -reach,
						high: reach,
					},
				] as const;
			}),
		);
		this.narrow(this.groupByColumn.values());
	}

	/**
	 * Puts the groups of two columns together, so that `column` stands `distance` px past
	 * `base` from then on.
	 *
	 * @returns Whether they are in one group now; false, with nothing changed, where some
	 *   gap could not be kept, some column would have to be moved past its reach, or the
	 *   group would stand both before and after another. Two columns in one group already
	 *   stay as they are, whatever the distance
	 */
	join(base: SlotColumn, column: SlotColumn, distance: number): boolean {
		const baseGroup = this.groupOf(base);
		const group = this.groupOf(column);
		if (baseGroup === group) {
			return true;
		}
		const shift =
			(baseGroup.acrossByColumn.get(base) as number) +
			distance -
			(group.acrossByColumn.get(column) as number);
		const joined: ColumnGroup = {
			acrossByColumn: new Map([
				...baseGroup.acrossByColumn,
				...[...group.acrossByColumn].map(
					([member, across]) => [member, across + shift] as const,
				),
			]),
			low: Math.max(baseGroup.low, group.low - shift),
			high: Math.min(baseGroup.high, group.high - shift),
		};
		if (!isAtLeast(joined.high, joined.low)) {
			return false;
		}
		this.regroup(joined);
		if (!this.isHeldFromBothSides(joined) && this.narrow([joined])) {
			return true;
		}
		this.regroup(baseGroup);
		this.regroup(group);
		return false;
	}

	/**
	 * Where every column is to stand, in px across the ranks: each group moved so that its
	 * columns stay as near as they can to where they stood, in the least squares.
	 */
	place(): ReadonlyMap<SlotColumn, number> {
		const groups = [...new Set(this.groupByColumn.values())];
		const indexByGroup = new Map(
			groups.map((group, index) => [group, index] as const),
		);
		const gaps = groups.flatMap((group, left) =>
			[...group.acrossByColumn].flatMap(([column, across]) =>
				[...column.after]
					.filter(([next]) => this.groupOf(next) !== group)
					.map(([next, gap]) => {
						const nextGroup = this.groupOf(next);
						return {
							left,
							right: indexByGroup.get(nextGroup) as number,
							gap:
								gap + across - (nextGroup.acrossByColumn.get(next) as number),
						};
					}),
			),
		);
		const order = orderTopologically(
			groups.length,
			gaps.map(({ left, right }) => [left, right] as const),
		);
		const positions = new Int32Array(groups.length);
		order.forEach((index, position) => {
			positions[index] = position;
		});
		const moves = solveSeparation(
			order.map((index) => {
				const { acrossByColumn } = groups[index];
				let sum = 0;
				for (const [column, across] of acrossByColumn) {
					sum += column.across - across;
				}
				return {
					desired: sum / acrossByColumn.size,
					isFixed: false,
					low: -Infinity,
					high: Infinity,
				};
			}),
			gaps.map(({ left, right, gap }) => ({
				left: positions[left],
				right: positions[right],
				gap,
			})),
		);
		return new Map(
			groups.flatMap(({ acrossByColumn, low, high }, index) => {
				// Two groups that keep their gap still do so clamped, as `low` and `high` do.
				const move = Math.min(high, Math.max(low, moves[positions[index]]));
				return [...acrossByColumn].map(
					([column, across]) => [column, across + move] as const,
				);
			}),
		);
	}

	private groupOf(column: SlotColumn): ColumnGroup {
		return this.groupByColumn.get(column) as ColumnGroup;
	}

	private regroup(group: ColumnGroup): void {
		for (const column of group.acrossByColumn.keys()) {
			this.groupByColumn.set(column, group);
		}
	}

	/**
	 * Whether some other group stands after the group on one row and before it on another,
	 * itself or through those next to it.
	 */
	private isHeldFromBothSides(group: ColumnGroup): boolean {
		const followers = new Set([group]);
		// Walking a set also yields what is added to it on the way.
		for (const follower of followers) {
			for (const { after } of follower.acrossByColumn.keys()) {
				for (const next of after.keys()) {
					const nextGroup = this.groupOf(next);
					if (nextGroup === group && follower !== group) {
						return true;
					}
					followers.add(nextGroup);
				}
			}
		}
		return false;
	}

	/**
	 * Brings `low` and `high` of the other groups in line with those of `changed`, which
	 * hold them off by the gaps.
	 *
	 * @returns False, with every group as it was, where one would be left with no place
	 */
	private narrow(changed: Iterable<ColumnGroup>): boolean {
		const before = new Map<ColumnGroup, { low: number; high: number }>();
		const pending = new Set(changed);
		/** @returns Whether the group still has a place */
		const limit = (group: ColumnGroup, low: number, high: number): boolean => {
			if (isAtLeast(group.low, low) && isAtLeast(high, group.high)) {
				return true;
			}
			if (!before.has(group)) {
				before.set(group, { low: group.low, high: group.high });
			}
			group.low = Math.max(group.low, low);
			group.high = Math.min(group.high, high);
			pending.add(group);
			return isAtLeast(group.high, group.low);
		};
		/** Keeps `column` at or past `across`, a place that moves with `group`. */
		const pushOn = (
			group: ColumnGroup,
			column: SlotColumn,
			across: number,
		): boolean => {
			const other = this.groupOf(column);
			const lead = across - (other.acrossByColumn.get(column) as number);
			return other === group
				? isAtLeast(0, lead)
				: limit(other, group.low + lead, Infinity);
		};
		/** Keeps `column` at or before `across`, likewise. */
		const holdBack = (
			group: ColumnGroup,
			column: SlotColumn,
			across: number,
		): boolean => {
			const other = this.groupOf(column);
			const lead = across - (other.acrossByColumn.get(column) as number);
			// Within one group pushOn answers it, asked for the column before.
			return other === group || limit(other, -Infinity, group.high + lead);
		};
		// Walking a set also yields what is added to it on the way.
		for (const group of pending) {
			pending.delete(group);
			for (const [
				{ before: previous, after },
				across,
			] of group.acrossByColumn) {
				if (
					![...after].every(([next, gap]) =>
						pushOn(group, next, across + gap),
					) ||
					![...previous].every(([column, gap]) =>
						holdBack(group, column, across - gap),
					)
				) {
					for (const [narrowed, { low, high }] of before) {
						narrowed.low = low;
						narrowed.high = high;
					}
					return false;
				}
			}
		}
		return true;
	}
}
