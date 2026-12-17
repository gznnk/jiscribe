import type { Rect } from "@jiscribe/geometry";

/**
 * The rect geometry as a document stores it for a type that supports auto height
 * (supportsAutoHeight): a `Rect` whose `height` may be absent. An absent height
 * follows the text the shape holds (calcAutoShapeHeight), and `x` / `y` then anchor
 * the shape's own top edge rather than the box's top-left once it is turned or
 * flipped (getObjectBounds states the rule). Every other rect type stores a plain
 * `Rect`.
 */
export type AutoHeightRect = Omit<Rect, "height"> & {
	/** Bounding-box height in px; absent = derived from the text. */
	height?: number;
};
