import type { BoundingBox, Point } from "@jiscribe/geometry";

/** The axis along which boxes are spaced evenly. */
export type DistributeAxis = "horizontal" | "vertical";

type AxisSpan = {
	/** Position of the box in the caller's list. */
	index: number;
	min: number;
	max: number;
	center: number;
};

const readAxisSpan = (
	{ left, top, right, bottom }: BoundingBox,
	index: number,
	axis: DistributeAxis,
): AxisSpan => {
	const [min, max] = axis === "horizontal" ? [left, right] : [top, bottom];
	return { index, min, max, center: (min + max) / 2 };
};

/**
 * How far each box moves so that the gaps between consecutive boxes along `axis`
 * are equal. Boxes are ordered by their centre (ties by their leading edge, then
 * by their place in `boxes`); the first and the last stay, the ones between are
 * placed in that order. A negative gap, boxes too large for the room, is applied
 * as is, so they overlap evenly. Nothing moves across the other axis.
 *
 * @param boxes - The units' axis-aligned boxes, in canvas coordinates
 * @returns One delta per box, in the order given; all zero for fewer than 3
 *   boxes, which leave none between the ends
 */
export const calcDistributeDeltas = (
	boxes: readonly BoundingBox[],
	axis: DistributeAxis,
): Point[] => {
	const deltas: Point[] = boxes.map(() => ({ x: 0, y: 0 }));
	// Two ends are needed to space anything between them.
	if (boxes.length < 2) {
		return deltas;
	}
	const spans: AxisSpan[] = boxes
		.map((box, index) => readAxisSpan(box, index, axis))
		.sort((a, b) => a.center - b.center || a.min - b.min || a.index - b.index);
	const first = spans[0];
	const last = spans[spans.length - 1];
	const between = spans.slice(1, -1);
	const betweenSize = between.reduce(
		(sum, span) => sum + span.max - span.min,
		0,
	);
	const gap = (last.min - first.max - betweenSize) / (spans.length - 1);

	let cursor = first.max + gap;
	for (const span of between) {
		const offset = cursor - span.min;
		deltas[span.index] =
			axis === "horizontal" ? { x: offset, y: 0 } : { x: 0, y: offset };
		cursor += span.max - span.min + gap;
	}
	return deltas;
};
