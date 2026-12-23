import type { NestedCanvasFit } from "@jiscribe/doc";
import type { Point } from "@jiscribe/geometry";
import {
	calcAffineTransformedPoint,
	calcInverseAffineTransformedPoint,
} from "@jiscribe/geometry";

/**
 * A point of one nested document in the space of another drawn beside it in the
 * same outer document: the point of the second at the same place on screen.
 *
 * @param point - The point, in the space of the document drawn at `srcFit`
 * @param srcFit - How the frame of the document `point` is given in draws it
 * @param dstFit - How the other frame draws its own; `scale` must be above 0
 */
export const mapPointBetweenFrames = (
	point: Point,
	srcFit: NestedCanvasFit,
	dstFit: NestedCanvasFit,
): Point => {
	const outerPoint = calcAffineTransformedPoint(
		point.x,
		point.y,
		srcFit.scale,
		srcFit.scale,
		0,
		srcFit.offsetX,
		srcFit.offsetY,
	);
	return calcInverseAffineTransformedPoint(
		outerPoint.x,
		outerPoint.y,
		dstFit.scale,
		dstFit.scale,
		0,
		dstFit.offsetX,
		dstFit.offsetY,
	);
};
