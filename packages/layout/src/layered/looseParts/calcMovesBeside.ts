import type { Point, Rect } from "@jiscribe/geometry";

import type { LayoutAxis } from "../../shared/LayoutAxis";

/** Something to stand beside the flow. */
export type BlockBeside = {
	/** What is levelled with the flow. */
	bounds: Rect;
	/** All it draws, `bounds` included. */
	drawnBounds: Rect;
};

/**
 * Where blocks go to stand in one row beside the flow, each level with the end of the flow
 * its first rank is at.
 *
 * The row keeps `nodeSpacing` from what the flow draws beside it and up to `rankSpacing`
 * past its end, so ranks further on may spread out under it.
 *
 * @param blocks - In their order across the ranks
 * @param side - The side of the flow the row is on, across the ranks
 * @param flow - `drawnBoxes` cover all the flow draws, its `bounds` included
 * @param isReversed - Whether the first rank is at the axis's far end (see isReversedFlow)
 * @returns How far each block has to move, in the order of `blocks`
 */
export const calcMovesBeside = (
	blocks: readonly BlockBeside[],
	side: "before" | "after",
	flow: { bounds: Rect; drawnBoxes: readonly Rect[] },
	{ nodeSpacing, rankSpacing }: { nodeSpacing: number; rankSpacing: number },
	axis: LayoutAxis,
	isReversed: boolean,
): Point[] => {
	const alongEnd = (box: Rect): number =>
		axis.alongStart(box) + axis.alongExtent(box);
	const acrossEnd = (box: Rect): number =>
		axis.acrossStart(box) + axis.acrossExtent(box);
	const readLevel = isReversed ? alongEnd : axis.alongStart;
	const levelled = blocks.map(({ bounds, drawnBounds }) => ({
		drawnBounds,
		along: readLevel(flow.bounds) - readLevel(bounds),
	}));

	// At least 1px, or a row and boxes with no extent along the ranks would not meet.
	const reach = Math.max(rankSpacing, 1);
	const rowStart =
		Math.min(
			...levelled.map(
				({ drawnBounds, along }) => axis.alongStart(drawnBounds) + along,
			),
		) - reach;
	const rowEnd =
		Math.max(
			...levelled.map(
				({ drawnBounds, along }) => alongEnd(drawnBounds) + along,
			),
		) + reach;
	const boxesBeside = flow.drawnBoxes.filter(
		(box) => axis.alongStart(box) < rowEnd && alongEnd(box) > rowStart,
	);

	if (side === "after") {
		let end = boxesBeside.reduce(
			(furthest, box) => Math.max(furthest, acrossEnd(box)),
			-Infinity,
		);
		return levelled.map(({ drawnBounds, along }) => {
			const across = end + nodeSpacing - axis.acrossStart(drawnBounds);
			end = across + acrossEnd(drawnBounds);
			return axis.make(across, along);
		});
	}
	let start = boxesBeside.reduce(
		(furthest, box) => Math.min(furthest, axis.acrossStart(box)),
		Infinity,
	);
	return levelled
		.reverse()
		.map(({ drawnBounds, along }) => {
			const across = start - nodeSpacing - acrossEnd(drawnBounds);
			start = across + axis.acrossStart(drawnBounds);
			return axis.make(across, along);
		})
		.reverse();
};
