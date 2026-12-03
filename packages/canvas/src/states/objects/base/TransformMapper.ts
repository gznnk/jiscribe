import type { TransformDoc } from "@jiscribe/doc/model/objects/base/TransformDoc";
import type { ObjectFeatures } from "@jiscribe/doc/model/objects/types/ObjectFeatures";
import { readTransformMode } from "@jiscribe/doc/model/objects/types/TransformMode";
import { roundDocRotation } from "@jiscribe/doc/rules/rounding/roundDocNumbers";

import type { TransformState } from "./TransformState";

/**
 * Maps TransformDoc to TransformState.
 * - rotation defaults to 0
 * - flipX/flipY convert to scaleX/scaleY (-1 for flipped, 1 for normal)
 * - lockAspectRatio defaults to false
 *
 * For a type never turned (`transform: "identity"`) the doc's `rotation` /
 * `flipX` / `flipY` are not read: the state is at rotation 0 / scale 1 whatever
 * a doc that skipped the parser says, and only `lockAspectRatio` comes across.
 *
 * @param doc - Transform properties in Doc format
 * @param features - The type's own declaration, whose `transform` is read through readTransformMode; pass the type's features constant rather than a literal, so the mapping cannot drift from the declaration
 * @returns Transform properties in State format
 */
export function mapTransformDocToState(
	doc: TransformDoc,
	features: Pick<ObjectFeatures, "transform">,
): TransformState {
	if (readTransformMode(features) === "identity") {
		return {
			rotation: 0,
			scaleX: 1,
			scaleY: 1,
			lockAspectRatio: doc.lockAspectRatio ?? false,
		};
	}
	const rotation = doc.rotation ?? 0;
	const flipX = doc.flipX ?? false;
	const flipY = doc.flipY ?? false;
	const scaleX = flipX ? -1 : 1;
	const scaleY = flipY ? -1 : 1;
	const lockAspectRatio = doc.lockAspectRatio ?? false;

	return {
		rotation,
		scaleX,
		scaleY,
		lockAspectRatio,
	};
}

/**
 * Maps TransformState to TransformDoc. Every field at its default is left out
 * as a key, not written as `undefined`, so `in` checks see only what persists.
 * - rotation is rounded to the persisted precision, then omitted if that lands on 0
 * - scaleX/scaleY convert to flipX/flipY (true if negative, omitted if positive)
 * - lockAspectRatio is written only when true
 *
 * For a type never turned (`transform: "identity"`) only `lockAspectRatio` is
 * written, whatever the state holds.
 *
 * @param state - Transform properties in State format
 * @param features - The type's own declaration, whose `transform` is read through readTransformMode; pass the type's features constant rather than a literal
 * @returns Transform properties in Doc format
 */
export function mapTransformStateToDoc(
	state: TransformState,
	features: Pick<ObjectFeatures, "transform">,
): TransformDoc {
	if (readTransformMode(features) === "identity") {
		return { ...(state.lockAspectRatio === true && { lockAspectRatio: true }) };
	}
	// Rounded before the 0 test so an angle that is only float noise away from
	// upright is dropped rather than persisted (roundDocNumbers).
	const rotation = roundDocRotation(state.rotation);

	return {
		...(rotation !== 0 && { rotation }),
		...(state.scaleX < 0 && { flipX: true }),
		...(state.scaleY < 0 && { flipY: true }),
		...(state.lockAspectRatio === true && { lockAspectRatio: true }),
	};
}
