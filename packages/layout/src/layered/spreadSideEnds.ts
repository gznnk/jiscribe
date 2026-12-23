import { FULL_ANCHOR_RANGE, scaleIntoAnchorRange } from "../shared/anchorRange";
import { EDGE_ANCHOR_FAN_RANGE } from "../shared/edgeSpacing";
import type { LayoutAnchorRange } from "../shared/types";

/**
 * Share of the wanted gap the ends beside a fixed one are narrowed down to before any
 * goes past the stretch a side's ends fan out over, toward the corner of the box.
 */
const LEAST_GAP_SHARE = 0.5;

/** One edge end on a side of a box, as the spreading sees it. */
export type SideEnd = {
	/** Position along the side, 0..1, as the anchor rules chose it. */
	t: number;
	/**
	 * Where along the side the edge is headed, as a ratio of the side's extent and
	 * without a clamp: below 0 or above 1 for an edge that turns toward a box beside
	 * the side. Ends are kept in this order, so edges leaving one side never cross.
	 */
	heading: number;
	/**
	 * True for an end that stays at `t`; the others give way to it. An end between two
	 * such ends stays put as well.
	 */
	isFixed?: boolean;
};

/**
 * Opens the ends on one side of a fixed end away from it: each stays at least a gap
 * past the one before it, the gap narrowed evenly where the room does not hold them
 * all. The room ends where the side's fan does, off the corner of the box; past that it
 * goes on only to an end already standing there, or as far as {@link LEAST_GAP_SHARE}
 * of the gaps needs.
 *
 * @param positions - Where the ends stand, the one next to the fixed end first
 * @param fixedPosition - Where the fixed end stands
 * @param reach - On the ends' side of the fixed one: where the fan ends, and how far an
 *   end may go at most, the end of the usable stretch
 * @param gap - Least distance wanted between two ends, as a ratio of the side
 */
const openAwayFrom = (
	positions: readonly number[],
	fixedPosition: number,
	{ fanEnd, limit }: { fanEnd: number; limit: number },
	gap: number,
): number[] => {
	const isTowardMax = limit > fixedPosition;
	const direction = isTowardMax ? 1 : -1;
	const [nearer, farther] = isTowardMax
		? [Math.min, Math.max]
		: [Math.max, Math.min];
	const roomEnd = nearer(
		limit,
		farther(
			fanEnd,
			fixedPosition + direction * LEAST_GAP_SHARE * gap * positions.length,
			...positions,
		),
	);
	const step =
		direction *
		Math.min(gap, Math.abs(roomEnd - fixedPosition) / positions.length);
	let previous = fixedPosition;
	return positions.map((position, index) => {
		const farthest = roomEnd - step * (positions.length - 1 - index);
		previous = nearer(farthest, farther(position, previous + step));
		return previous;
	});
};

/**
 * Open up the ends of a side that sit closer than `minimumGap` to each other, in the
 * order of their headings: an end is moved on only as far as the one before it makes
 * it, and the stack is moved back when it would run past the end of the side's usable
 * stretch. Where some ends are fixed, the others open away from them instead, both
 * ways, off the corners of the box (see openAwayFrom). Pure: the input is left alone.
 *
 * @param ends - The ends on one side, in any order
 * @param extent - Length of the side in px, which turns `minimumGap` into a ratio
 * @param minimumGap - Least distance in px two ends may have
 * @param usable - The stretch of the side the ends may sit on, as ratios of the whole
 *   side; defaults to all of it. Fixed ends have to lie on it. A stack too wide for it
 *   keeps the gaps it can and piles the rest against its start; beside a fixed end the
 *   gaps narrow alike instead
 * @param fan - The part of `usable` the ends beside a fixed one keep to while there is
 *   room; defaults to its {@link EDGE_ANCHOR_FAN_RANGE}
 * @returns The ends' new positions, by the same index as `ends`, each within `usable`
 */
export const spreadSideEnds = (
	ends: readonly SideEnd[],
	extent: number,
	minimumGap: number,
	usable: LayoutAnchorRange = FULL_ANCHOR_RANGE,
	fan: LayoutAnchorRange = scaleIntoAnchorRange(usable, EDGE_ANCHOR_FAN_RANGE),
): number[] => {
	const positions = ends.map(({ t }) => t);
	if (ends.length < 2 || extent <= 0) {
		return positions;
	}
	const gap = minimumGap / extent;
	const order = positions
		.map((_, index) => index)
		.sort(
			(a, b) =>
				ends[a].heading - ends[b].heading || ends[a].t - ends[b].t || a - b,
		);
	const isFixedAt = (index: number): boolean => ends[index].isFixed === true;
	const firstFixed = order.findIndex(isFixedAt);
	if (firstFixed >= 0) {
		const lastFixed = order.findLastIndex(isFixedAt);
		for (const { fixed, others, reach } of [
			{
				fixed: order[firstFixed],
				others: order.slice(0, firstFixed).reverse(),
				reach: { fanEnd: fan.min, limit: usable.min },
			},
			{
				fixed: order[lastFixed],
				others: order.slice(lastFixed + 1),
				reach: { fanEnd: fan.max, limit: usable.max },
			},
		]) {
			openAwayFrom(
				others.map((index) => positions[index]),
				positions[fixed],
				reach,
				gap,
			).forEach((position, rank) => {
				positions[others[rank]] = position;
			});
		}
		return positions;
	}
	// Forward: each end sits no earlier than a gap after the one before it.
	for (let rank = 1; rank < order.length; rank += 1) {
		const previous = positions[order[rank - 1]];
		positions[order[rank]] = Math.max(positions[order[rank]], previous + gap);
	}
	// Backward: pull the stack back from past the usable end, keeping the gaps.
	positions[order[order.length - 1]] = Math.min(
		usable.max,
		positions[order[order.length - 1]],
	);
	for (let rank = order.length - 2; rank >= 0; rank -= 1) {
		const next = positions[order[rank + 1]];
		positions[order[rank]] = Math.min(positions[order[rank]], next - gap);
	}
	return positions.map((position) => Math.max(usable.min, position));
};
