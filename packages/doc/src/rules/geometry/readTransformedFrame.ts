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
 *   it already reads as the frame it is read as: a type with `turnAndFlip` (or a
 *   value without `features`) carrying all three fields, or a type without
 *   `turnAndFlip` holding exactly rotation 0 / scaleX 1 / scaleY 1. Else a fresh
 *   copy per call, with every field carried over (`features` included) and the
 *   transform fields set: rotation 0, scale 1 for each one missing, or all three
 *   for a type without `turnAndFlip`
 */
export const readTransformedFrame = <T extends object>(
	value: T,
): (T & TransformedFrame) | null => {
	if (!isFrame(value)) {
		return null;
	}
	const { features } = value as { features?: unknown };
	if (
		isObject(features) &&
		!readTransformFeatures(features as Pick<ObjectFeatures, "transform">)
			.turnAndFlip
	) {
		return readUnturned(value);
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

/** A frame of a type without `turnAndFlip`, read unturned: itself when it already holds the identity. */
const readUnturned = <T extends Frame>(value: T): T & TransformedFrame => {
	const { rotation, scaleX, scaleY } = value as Frame & Partial<Transform>;
	if (
		rotation === IDENTITY_TRANSFORM.rotation &&
		scaleX === IDENTITY_TRANSFORM.scaleX &&
		scaleY === IDENTITY_TRANSFORM.scaleY
	) {
		return value as T & TransformedFrame;
	}
	return { ...value, ...IDENTITY_TRANSFORM };
};
