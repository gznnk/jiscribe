import type { ObjectShapeStyleDefaultsRegistry } from "@jiscribe/doc";

import type { ObjectState } from "../../../states/objects/base/ObjectState";
import type { StrokeStyleState } from "../../../states/objects/base/StrokeStyleState";

/**
 * How far an object's border reaches outside its edge, in world units: half the
 * width it is drawn with, a border being centred on the edge. What stands off
 * the border rather than the edge adds it to its own distance.
 *
 * The width alone is read, so a transparent border counts as a drawn one. Half
 * the width is short of a pointed corner's mitre (the tips of a diamond), which
 * reaches further out the sharper the corner.
 *
 * @param object - The object the border belongs to; 0 for a type without the `stroke` feature
 * @param shapeStyleDefaultsRegistry - The canvas's own registry, for the width of an object stating none
 */
export const resolveBorderOutset = (
	object: ObjectState & Partial<StrokeStyleState>,
	shapeStyleDefaultsRegistry: ObjectShapeStyleDefaultsRegistry,
): number =>
	object.features?.stroke
		? shapeStyleDefaultsRegistry.resolveShapeStyle(object.type, {
				strokeWidth: object.strokeWidth,
			}).strokeWidth / 2
		: 0;
