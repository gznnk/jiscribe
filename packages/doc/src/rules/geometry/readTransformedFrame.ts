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
 * The rotation and flips a frame is turned and flipped by, read without building
 * the frame — what a renderer drawing the frame by its own fields takes.
 * readTransformedFrame reads its transform through this.
 *
 * @param value - A canvas state, a doc-layer endpoint owner or a bare frame;
 *   only its `features` and its `rotation` / `scaleX` / `scaleY` are read, so it
 *   need not be a frame. Its `features`, when it carries them, decide: with
 *   `turnAndFlip` the three fields are read, without it they are ignored, stray
 *   ones included. Without `features` the fields are read where present
 * @returns {@link IDENTITY_TRANSFORM} itself, shared and frozen, for a type
 *   without `turnAndFlip` and for a value carrying none of the three fields. The
 *   value itself when the three form a Transform (isTransform). Else a fresh
 *   `{ rotation, scaleX, scaleY }`, each field present taken as it stands and
 *   rotation 0 / scale 1 for each one missing — the only case that allocates
 */
export const readFrameTransform = (value: object): Readonly<Transform> => {
	const { features } = value as { features?: unknown };
	if (
		isObject(features) &&
		!readTransformFeatures(features as Pick<ObjectFeatures, "transform">)
			.turnAndFlip
	) {
		return IDENTITY_TRANSFORM;
	}
	if (isTransform(value)) {
		return value;
	}
	const { rotation, scaleX, scaleY } = value as Partial<Transform>;
	if (rotation === undefined && scaleX === undefined && scaleY === undefined) {
		return IDENTITY_TRANSFORM;
	}
	return {
		rotation: rotation ?? IDENTITY_TRANSFORM.rotation,
		scaleX: scaleX ?? IDENTITY_TRANSFORM.scaleX,
		scaleY: scaleY ?? IDENTITY_TRANSFORM.scaleY,
	};
};

/**
 * A value that may be a frame, read as the frame it is turned and flipped by —
 * what a geometry calculation taking a TransformedFrame is handed. A frame of a
 * type without `turnAndFlip` reads as unturned, so it is resized, snapped,
 * anchored and outlined like an unturned one of a type that turns. The
 * transform is read by readFrameTransform.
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
	const fields = value as Frame & Partial<Transform>;
	const transform = readFrameTransform(value);
	if (
		transform === fields ||
		(transform === IDENTITY_TRANSFORM &&
			fields.rotation === IDENTITY_TRANSFORM.rotation &&
			fields.scaleX === IDENTITY_TRANSFORM.scaleX &&
			fields.scaleY === IDENTITY_TRANSFORM.scaleY)
	) {
		return value as T & TransformedFrame;
	}
	return {
		...value,
		rotation: transform.rotation,
		scaleX: transform.scaleX,
		scaleY: transform.scaleY,
	};
};
