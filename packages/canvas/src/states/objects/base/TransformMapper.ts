import type { TransformDoc } from "@jiscribe/doc/model/objects/base/TransformDoc";
import type { ObjectFeatures } from "@jiscribe/doc/model/objects/types/ObjectFeatures";
import { readTransformFeatures } from "@jiscribe/doc/model/objects/types/TransformFeatures";
import { roundDocRotation } from "@jiscribe/doc/rules/rounding/roundDocNumbers";
import type { Transform } from "@jiscribe/geometry";

import type { AspectLockState } from "./TransformState";

/**
 * The state's transform fields per flag a declaration sets, read at the type
 * level the way readTransformFeatures reads them at run time.
 */
type TransformStateOf<F extends Pick<ObjectFeatures, "transform">> =
	(F["transform"] extends true | { turnAndFlip: true } ? Transform : object) &
		(F["transform"] extends true | { aspectLock: true }
			? Required<AspectLockState>
			: object);

/**
 * Maps TransformDoc to the state's transform fields, per flag of the type's
 * `features.transform`:
 * - `turnAndFlip`: rotation defaults to 0; flipX/flipY convert to scaleX/scaleY
 *   (-1 for flipped, 1 for normal)
 * - `aspectLock`: lockAspectRatio defaults to false
 *
 * A field of a flag left undeclared is neither read from the doc nor put on the
 * state, whatever a doc that skipped the parser says.
 *
 * @param doc - Transform properties in Doc format
 * @param features - The type's own declaration, whose `transform` is read through readTransformFeatures; pass the type's features constant rather than a literal, so the mapping cannot drift from the declaration
 * @returns A fresh object holding only the fields the declaration carries
 */
export function mapTransformDocToState<
	F extends Pick<ObjectFeatures, "transform">,
>(doc: TransformDoc, features: F): TransformStateOf<F> {
	const { turnAndFlip, aspectLock } = readTransformFeatures(features);
	const state: Partial<Transform> & AspectLockState = {};
	if (turnAndFlip) {
		state.rotation = doc.rotation ?? 0;
		state.scaleX = doc.flipX === true ? -1 : 1;
		state.scaleY = doc.flipY === true ? -1 : 1;
	}
	if (aspectLock) {
		state.lockAspectRatio = doc.lockAspectRatio ?? false;
	}
	return state as TransformStateOf<F>;
}

/**
 * Maps the state's transform fields to TransformDoc, per flag of the type's
 * `features.transform`. Every field at its default is left out as a key, not
 * written as `undefined`, so `in` checks see only what persists.
 * - `turnAndFlip`: rotation is rounded to the persisted precision, then omitted
 *   if that lands on 0; scaleX/scaleY convert to flipX/flipY (true if negative,
 *   omitted if positive)
 * - `aspectLock`: lockAspectRatio is written only when true
 *
 * A field of a flag left undeclared is not written, whatever the state holds.
 *
 * @param state - Transform properties in State format; a field of a flag left undeclared may be absent
 * @param features - The type's own declaration, whose `transform` is read through readTransformFeatures; pass the type's features constant rather than a literal
 * @returns Transform properties in Doc format
 */
export function mapTransformStateToDoc(
	state: Partial<Transform> & AspectLockState,
	features: Pick<ObjectFeatures, "transform">,
): TransformDoc {
	const { turnAndFlip, aspectLock } = readTransformFeatures(features);
	const doc: TransformDoc = {};
	if (turnAndFlip) {
		// Rounded before the 0 test so an angle that is only float noise away from
		// upright is dropped rather than persisted (roundDocNumbers).
		const rotation = roundDocRotation(state.rotation ?? 0);
		if (rotation !== 0) {
			doc.rotation = rotation;
		}
		if ((state.scaleX ?? 1) < 0) {
			doc.flipX = true;
		}
		if ((state.scaleY ?? 1) < 0) {
			doc.flipY = true;
		}
	}
	if (aspectLock && state.lockAspectRatio === true) {
		doc.lockAspectRatio = true;
	}
	return doc;
}
