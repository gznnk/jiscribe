import { degreesToRadians } from "../common/degreesToRadians";
import { calcAffineTransformedPoint } from "../transform/calcAffineTransformedPoint";
import type { Dimensions } from "../types/Dimensions";
import type { Point } from "../types/Point";
import type { Transform } from "../types/Transform";

/**
 * The inverse of `calcFrameKeyPoint(frame, "topCenter")`: the center a box of
 * `size` needs for its own transformed top-center point to land on `topCenter`.
 * Pinning that point while the height changes grows the box away from its own
 * top edge alone, along the axis its rotation and vertical flip turn "down" to.
 *
 * @param topCenter - The point to pin the box on, in world coordinates
 * @param size - The box's size in local px, before the transform; only the height moves the center, and a zero height answers `topCenter` itself
 * @param transform - Rotation (degrees) and flips of the box; a TransformedFrame satisfies it as it stands. A horizontal flip leaves the answer unchanged
 * @returns The center in world coordinates, unrounded
 */
export const calcFrameCenterFromTopCenter = (
	topCenter: Point,
	size: Dimensions,
	transform: Transform,
): Point =>
	calcAffineTransformedPoint(
		0,
		size.height / 2,
		transform.scaleX,
		transform.scaleY,
		degreesToRadians(transform.rotation),
		topCenter.x,
		topCenter.y,
	);
