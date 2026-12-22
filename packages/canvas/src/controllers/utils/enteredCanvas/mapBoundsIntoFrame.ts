import type { NestedCanvasFit } from "@jiscribe/doc";
import type { BoundingBox } from "@jiscribe/geometry";

/**
 * A box of the outer document in a nested document's own space: where the box
 * lies on screen, seen from inside (see mapViewportIntoFrame).
 *
 * @param bounds - The box in the outer document's space
 * @param fit - How the frame draws its document; `scale` must be above 0
 */
export const mapBoundsIntoFrame = (
	bounds: BoundingBox,
	{ scale, offsetX, offsetY }: NestedCanvasFit,
): BoundingBox => ({
	left: (bounds.left - offsetX) / scale,
	top: (bounds.top - offsetY) / scale,
	right: (bounds.right - offsetX) / scale,
	bottom: (bounds.bottom - offsetY) / scale,
});
