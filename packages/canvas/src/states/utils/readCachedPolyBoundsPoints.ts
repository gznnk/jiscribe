import { isClosedPoly } from "@jiscribe/doc";
import type { ObjectFeatures } from "@jiscribe/doc";
import { collectPolyBoundsPoints } from "@jiscribe/geometry";
import type { Point, PolyVertex } from "@jiscribe/geometry";

/** Flattened outlines by the `points` array they were taken from, and whether it was read closed. */
const flattenedOutlines = new WeakMap<
	readonly PolyVertex[],
	{ closed: boolean; points: readonly Point[] }
>();

/**
 * The points a poly state's extent is measured from (collectPolyBoundsPoints),
 * read closed where its type closes the outline (isClosedPoly). A shape with no
 * curve gives its own `points` array; a curved one's flattened outline is kept
 * per `points` array, so the readers that run every frame (the selection frame,
 * the group frame, the hit test) flatten it once. A write in place to `points`
 * goes unnoticed; a state never makes one.
 *
 * @param poly - A poly state; one without `features` (a synthetic state) is read open
 * @returns Read-only: the state's own `points` or the cached outline
 */
export const readCachedPolyBoundsPoints = (poly: {
	points: readonly PolyVertex[];
	features?: ObjectFeatures;
}): readonly Point[] => {
	const closed = poly.features !== undefined && isClosedPoly(poly.features);
	const cached = flattenedOutlines.get(poly.points);
	if (cached !== undefined && cached.closed === closed) {
		return cached.points;
	}
	const points = collectPolyBoundsPoints(poly.points, closed);
	if (points !== poly.points) {
		flattenedOutlines.set(poly.points, { closed, points });
	}
	return points;
};
