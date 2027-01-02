import type { Transform } from "@jiscribe/geometry";

/**
 * Whether a transform moves a shape's own top edge — the frame's `topCenter`
 * key point, the side its first line of text is on — off the top of its box
 * before the turn: a turn by other than whole turns, or a vertical flip. Where
 * it does, a rect storing no `height` reads its `x` / `y` as that edge rather
 * than as its box's top-left (see getObjectBounds); where it does not, the two
 * readings are the same box, which is what lets such a shape keep its numbers
 * exact.
 *
 * @param transform - `rotation` in degrees, any magnitude or sign (360 and -720 are whole turns), and `scaleY` -1 for a vertical flip, 1 otherwise; a horizontal flip leaves the top edge where it is, so `scaleX` is not read
 */
export const isOwnTopEdgeMovedOffBoxTop = (
	transform: Pick<Transform, "rotation" | "scaleY">,
): boolean => transform.rotation % 360 !== 0 || transform.scaleY === -1;
