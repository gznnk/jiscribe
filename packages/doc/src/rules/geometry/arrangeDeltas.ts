import type { Rect } from "@jiscribe/geometry";

/** Which edge (or midline) of the selection every object is brought to. */
export type AlignEdge =
	"left" | "centerX" | "right" | "top" | "centerY" | "bottom";

/** Axis objects are spread along; the other axis is left alone. */
export type DistributeAxis = "horizontal" | "vertical";

/**
 * Whether aligning on `edge` moves objects along x.
 *
 * @param edge - "left", "centerX" and "right" are lines objects reach by moving
 *   along x; "top", "centerY" and "bottom" by moving along y
 * @returns true when the deltas of {@link calcAlignDeltas} for `edge` are x deltas,
 *   false when they are y deltas
 */
export const isHorizontalAlignEdge = (edge: AlignEdge): boolean =>
	edge === "left" || edge === "centerX" || edge === "right";

/** Where `edge` sits on one box. */
const readEdge = (box: Rect, edge: AlignEdge): number => {
	switch (edge) {
		case "left":
			return box.x;
		case "right":
			return box.x + box.width;
		case "centerX":
			return box.x + box.width / 2;
		case "top":
			return box.y;
		case "bottom":
			return box.y + box.height;
		case "centerY":
			return box.y + box.height / 2;
	}
};

/**
 * How far each box moves so that its `edge` lies on the same edge of the box
 * around all of them. Only the edge's own axis moves (isHorizontalAlignEdge
 * tells which), so one number per box says it all.
 *
 * @param boxes - The boxes in one coordinate space, in the caller's order; any
 *   number, the caller deciding how few are worth aligning
 * @param edge - Edge or midline every box is brought onto; the reference is that
 *   line of the box around them all, so the selection as a whole stays put
 * @returns One delta per box along the edge's axis, in the order of `boxes`;
 *   `[]` for no boxes and `[0]` for one. Not rounded
 */
export const calcAlignDeltas = (
	boxes: readonly Rect[],
	edge: AlignEdge,
): number[] => {
	if (boxes.length === 0) {
		return [];
	}
	const isHorizontal = isHorizontalAlignEdge(edge);
	const starts = boxes.map((box) => (isHorizontal ? box.x : box.y));
	const ends = boxes.map((box) =>
		isHorizontal ? box.x + box.width : box.y + box.height,
	);
	const start = Math.min(...starts);
	const end = Math.max(...ends);
	let target = (start + end) / 2;
	if (edge === "left" || edge === "top") {
		target = start;
	} else if (edge === "right" || edge === "bottom") {
		target = end;
	}
	return boxes.map((box) => target - readEdge(box, edge));
};

/**
 * How far each box moves so that the gaps between consecutive boxes along `axis`
 * are equal. Boxes are ordered by their leading edge (left, or top), a tie keeping
 * the order of `boxes`, and laid out in that order from where the first one starts,
 * which never moves.
 *
 * With `spacing` omitted the first and the last in that order stay and the gap is
 * what divides the room between them evenly. That room runs from the first one's
 * start to the end of the one that starts last, so a box starting inside another
 * one can leave the gap negative; a negative gap is applied as is, overlapping the
 * boxes evenly.
 *
 * @param boxes - The boxes in one coordinate space, in the caller's order
 * @param axis - "horizontal" spaces along x, "vertical" along y
 * @param spacing - Gap in px between one box's trailing edge and the next one's
 *   leading edge; 0 butts them together and a negative value overlaps them.
 *   Omitted, the gap evens out the room the boxes already span
 * @returns One delta per box along `axis`, in the order of `boxes`; `[]` for no
 *   boxes, and all zeros for fewer than 3 boxes without `spacing` or fewer than 2
 *   with it. Not rounded
 */
export const calcDistributeDeltas = (
	boxes: readonly Rect[],
	axis: DistributeAxis,
	spacing?: number,
): number[] => {
	const deltas = boxes.map(() => 0);
	if (boxes.length < (spacing === undefined ? 3 : 2)) {
		return deltas;
	}
	const isHorizontal = axis === "horizontal";
	const spans = boxes
		.map((box, index) => ({
			index,
			start: isHorizontal ? box.x : box.y,
			size: isHorizontal ? box.width : box.height,
		}))
		// Array.prototype.sort is stable, so a tie keeps the caller's order.
		.sort((left, right) => left.start - right.start);
	const first = spans[0];
	const last = spans[spans.length - 1];
	const totalSize = spans.reduce((sum, span) => sum + span.size, 0);
	const gap =
		spacing ??
		(last.start + last.size - first.start - totalSize) / (spans.length - 1);

	let cursor = first.start;
	for (const span of spans) {
		deltas[span.index] = cursor - span.start;
		cursor += span.size + gap;
	}
	if (spacing === undefined) {
		// The loop lands it there up to rounding; it stays by definition.
		deltas[last.index] = 0;
	}
	return deltas;
};
