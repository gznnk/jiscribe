import { isAtLeast } from "../shared/coordinate";
import { EDGE_END_SPACING } from "../shared/edgeSpacing";

/** One end on a side of its box, everything on it in px along the side from its start. */
export type EndOnSide = {
	at: number;
	/** The stretch of the side the end may sit on. */
	usable: { min: number; max: number };
	/** The other ends of the side that stay where they are. */
	taken: readonly number[];
};

/** Whether `at` stands EDGE_END_SPACING or more from each of `taken`. */
export const isClearOf = (at: number, taken: readonly number[]): boolean =>
	taken.every((other) => isAtLeast(Math.abs(at - other), EDGE_END_SPACING));

/**
 * How far in px to slide `ends`, all of them alike, for each to stand clear of those taken
 * on its side (see isClearOf) within its usable stretch: the least such move, the one
 * toward the side's start of two as long; 0 where there is none.
 *
 * @param ends - Need not be on one side: the two ends of a straight edge slide alike too
 */
export const calcClearingSlide = (ends: readonly EndOnSide[]): number =>
	[
		0,
		...ends.flatMap(({ at, taken }) =>
			taken.flatMap((other) => [
				other - EDGE_END_SPACING - at,
				other + EDGE_END_SPACING - at,
			]),
		),
	]
		.filter((slide) =>
			ends.every(
				({ at, usable, taken }) =>
					isAtLeast(at + slide, usable.min) &&
					isAtLeast(usable.max, at + slide) &&
					isClearOf(at + slide, taken),
			),
		)
		.sort((a, b) => Math.abs(a) - Math.abs(b) || a - b)[0] ?? 0;
