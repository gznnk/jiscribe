import { normalizeAngleDeg } from "@jiscribe/geometry";

import type { ObjectRecord } from "../../model/objects/base/ObjectRecord";
import type { ObjectDocDefinition } from "../../plugin/ObjectDocDefinition";
import { roundDocRotation } from "../../rules/rounding/roundDocNumbers";
import { DocOperationError } from "../errors";

// The rotation field `setRotation` and `addObject` both write, checked and applied here so
// neither op restates the other's rules.

/**
 * Bring an angle into the range the doc stores, failing on a value that is not an angle.
 *
 * @param rotation - Degrees, clockwise, of any magnitude and sign
 * @returns The same angle within [0, 360)
 * @throws {@link DocOperationError} for NaN and for either infinity, which name no direction
 */
export const requireRotationDegrees = (rotation: number): number => {
	if (!Number.isFinite(rotation)) {
		throw new DocOperationError(
			`rotation must be a finite number of degrees, got ${rotation}`,
		);
	}
	return normalizeAngleDeg(rotation);
};

/**
 * An angle as the canvas stores one: within [0, 360) and rounded to
 * `PRECISION.ROTATION`, an angle that rounds up to 360 being 0.
 *
 * @param rotation - Degrees, clockwise, of any magnitude and sign; must be finite
 */
export const roundRotationDegrees = (rotation: number): number => {
	const rounded = roundDocRotation(normalizeAngleDeg(rotation));
	return rounded >= 360 ? 0 : rounded;
};

/**
 * Whether a rotation applies to a type at all, `false` naming the ones with no angle
 * to write (polygon, polyline, connector). {@link applyRotation} asks this before it
 * writes, and `addObject` before it hands the angle to a factory whose placement
 * depends on it (a point geometry's stored corner is a rotated one).
 *
 * @param definition - The object's own definition, or undefined for a type this build does not know, which takes no rotation either
 */
export const acceptsRotation = (
	definition: ObjectDocDefinition | undefined,
): boolean => definition?.features.transform === true;

/**
 * Turn an object to a given angle, mutating it in place. Shared by `setRotation` and by
 * `addObject`, which turns what the factory just built.
 *
 * A type without `features.transform` — polygon, polyline, connector — has no rotation to
 * write, and is left alone rather than given a property its schema does not allow.
 *
 * @param object - Mutated in place
 * @param rotation - Degrees within [0, 360), as {@link requireRotationDegrees} returns; 0
 *   removes the property, since an absent rotation is the identity (see TransformDoc)
 * @param definition - The object's own definition, whose `features.transform` decides
 *   whether the angle applies
 * @returns Whether the angle was written
 */
export const applyRotation = (
	object: ObjectRecord,
	rotation: number,
	definition: ObjectDocDefinition | undefined,
): boolean => {
	if (!acceptsRotation(definition)) {
		return false;
	}
	if (rotation === 0) {
		delete object.rotation;
	} else {
		object.rotation = rotation;
	}
	return true;
};

/**
 * Whether the doc turns the object off its box: a `rotation` that is not a whole turn,
 * or `flipX` / `flipY` set.
 *
 * @param object - Any doc object; a field of another type, or one left out, counts as no turn
 */
export const isTransformed = (object: ObjectRecord): boolean =>
	(typeof object.rotation === "number" && object.rotation % 360 !== 0) ||
	object.flipX === true ||
	object.flipY === true;
