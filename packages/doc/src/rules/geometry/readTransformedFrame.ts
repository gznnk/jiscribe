import { isObject } from "@jiscribe/basic-validators";
import {
	isFrame,
	isTransform,
	type Frame,
	type Transform,
	type TransformedFrame,
} from "@jiscribe/geometry";

import type { ObjectFeatures } from "../../model/objects/types/ObjectFeatures";
import { readTransformFeatures } from "../../model/objects/types/TransformFeatures";

/** The transform a frame never turned or flipped is read with: rotation 0, scale 1. */
export const IDENTITY_TRANSFORM: Readonly<Transform> = Object.freeze({
	rotation: 0,
	scaleX: 1,
	scaleY: 1,
});

/**
 * The copy read for each value that is not itself the frame it is read as, so a
 * value is copied once however often it is read and the copy keeps its identity
 * for a memo comparing it. Keyed by the value: a state is replaced, not mutated,
 * so an entry never goes stale.
 */
const readCopies = new WeakMap<object, TransformedFrame>();

/**
 * A value that may be a frame, read as the frame it is turned and flipped by —
 * what a geometry calculation taking a TransformedFrame is handed. A frame of a
 * type without `turnAndFlip` reads as unturned, so it is resized, snapped,
 * anchored and outlined like an unturned one of a type that turns.
 *
 * Use the result for geometry only: where the value goes on being used as the
 * object (a registry callback, an identity-keyed cache, the base of a state
 * written back), pass the value itself.
 *
 * @param value - A canvas state, a doc-layer endpoint owner or anything else.
 *   Its `features`, when it carries them, decide: with `turnAndFlip` its
 *   `rotation` / `scaleX` / `scaleY` are read, without it they are ignored, stray
 *   ones included. Without `features` (a selection's synthesized frame, a bare
 *   frame) the fields are read where present
 * @returns null when the value is not a frame (isFrame: `cx` / `cy` / `width` /
 *   `height`, whatever `features.geometry` says). Otherwise the value itself when
 *   it is read turned and carries all three fields; else a copy with every field
 *   carried over (`features` included) and the transform fields set — rotation 0,
 *   scale 1 for each one missing, or all three for a type without `turnAndFlip`.
 *   The copy is made once per value: every later read of the same value hands back
 *   the same copy, so treat the value as immutable once read
 */
export const readTransformedFrame = <T extends object>(
	value: T,
): (T & TransformedFrame) | null => {
	if (!isFrame(value)) {
		return null;
	}
	const cached = readCopies.get(value);
	if (cached !== undefined) {
		return cached as T & TransformedFrame;
	}
	const copy = readCopy(value);
	if (copy !== value) {
		readCopies.set(value, copy);
	}
	return copy;
};

/** The value read as a TransformedFrame: itself when it already is one as read, else a fresh copy. */
const readCopy = <T extends Frame>(value: T): T & TransformedFrame => {
	if (
		"features" in value &&
		isObject(value.features) &&
		!readTransformFeatures(value.features as Pick<ObjectFeatures, "transform">)
			.turnAndFlip
	) {
		return { ...value, ...IDENTITY_TRANSFORM };
	}
	if (isTransform(value)) {
		return value;
	}
	const { rotation, scaleX, scaleY } = value as Frame & Partial<Transform>;
	return {
		...value,
		rotation: rotation ?? IDENTITY_TRANSFORM.rotation,
		scaleX: scaleX ?? IDENTITY_TRANSFORM.scaleX,
		scaleY: scaleY ?? IDENTITY_TRANSFORM.scaleY,
	};
};
