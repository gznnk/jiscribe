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
 * The transform fields `Source` shares with `Fields`, typed as `Fields` types
 * them. Intersected with a parameter it accepts a doc or state carrying none of
 * the fields (a type that declares no transform flag) while still refusing one
 * that carries a field under a conflicting type.
 */
type TransformFieldsOf<Source, Fields> = {
	[K in keyof Source & keyof Fields]?: Fields[K];
};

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
 * @param doc - The type's doc, or its transform part; the fields a declaration does not carry may be missing from its type altogether
 * @param features - The type's own declaration, whose `transform` is read through readTransformFeatures; pass the type's features constant rather than a literal, so the mapping cannot drift from the declaration
 * @returns A fresh object holding only the fields the declaration carries
 */
export function mapTransformDocToState<
	D extends object,
	F extends Pick<ObjectFeatures, "transform">,
>(
	doc: D & TransformFieldsOf<D, TransformDoc>,
	features: F,
): TransformStateOf<F> {
	const { turnAndFlip, aspectLock } = readTransformFeatures(features);
	const transformDoc: TransformDoc = doc;
	const state: Partial<Transform> & AspectLockState = {};
	if (turnAndFlip) {
		state.rotation = transformDoc.rotation ?? 0;
		state.scaleX = transformDoc.flipX === true ? -1 : 1;
		state.scaleY = transformDoc.flipY === true ? -1 : 1;
	}
	if (aspectLock) {
		state.lockAspectRatio = transformDoc.lockAspectRatio ?? false;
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
 * @param state - The type's state, or its transform part; the fields a declaration does not carry may be missing from its type altogether
 * @param features - The type's own declaration, whose `transform` is read through readTransformFeatures; pass the type's features constant rather than a literal
 * @returns Transform properties in Doc format
 */
export function mapTransformStateToDoc<S extends object>(
	state: S & TransformFieldsOf<S, Partial<Transform> & AspectLockState>,
	features: Pick<ObjectFeatures, "transform">,
): TransformDoc {
	const { turnAndFlip, aspectLock } = readTransformFeatures(features);
	const transformState: Partial<Transform> & AspectLockState = state;
	const doc: TransformDoc = {};
	if (turnAndFlip) {
		// Rounded before the 0 test so an angle that is only float noise away from
		// upright is dropped rather than persisted (roundDocNumbers).
		const rotation = roundDocRotation(transformState.rotation ?? 0);
		if (rotation !== 0) {
			doc.rotation = rotation;
		}
		if ((transformState.scaleX ?? 1) < 0) {
			doc.flipX = true;
		}
		if ((transformState.scaleY ?? 1) < 0) {
			doc.flipY = true;
		}
	}
	if (aspectLock && transformState.lockAspectRatio === true) {
		doc.lockAspectRatio = true;
	}
	return doc;
}
