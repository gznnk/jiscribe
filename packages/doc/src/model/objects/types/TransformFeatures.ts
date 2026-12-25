import { isPointsGeometry } from "./GeometryType";
import type { ObjectFeatures } from "./ObjectFeatures";
import {
	ASPECT_LOCK_KEYS,
	TRANSFORM_STYLE_KEYS,
	TURN_AND_FLIP_KEYS,
} from "../base/TransformDoc";

/**
 * What `ObjectFeatures.transform` declares, read as two flags (readTransformFeatures).
 */
export type TransformFeatures = {
	/**
	 * The doc carries `rotation` / `flipX` / `flipY` and the state `rotation` /
	 * `scaleX` / `scaleY`; the frame is turned and flipped by them. Without it a
	 * framed type is never turned or flipped (isUnturnableFrame).
	 */
	readonly turnAndFlip: boolean;
	/** The doc and the state carry `lockAspectRatio`, which a resize honours. */
	readonly aspectLock: boolean;
};

/**
 * One frozen reading per combination of the two flags, indexed by
 * `turnAndFlip | aspectLock << 1`.
 */
const READINGS: readonly TransformFeatures[] = Array.from(
	{ length: 4 },
	(_, index) =>
		Object.freeze({
			turnAndFlip: (index & 1) !== 0,
			aspectLock: (index & 2) !== 0,
		}),
);

/** The reading of `true`: both flags. */
const ALL = READINGS[3];

/** The reading of an omitted field, `false`, `{}` and anything else: no flag. */
const NONE = READINGS[0];

/**
 * The one reading of `ObjectFeatures.transform`: every reader goes through this
 * rather than testing the field itself, since `true` and the object form spell
 * the same flags differently.
 *
 * @param features - The type's declaration; only `transform` is read, so a
 *   wider features object (or a `Pick` of it) is accepted
 * @returns One of four frozen shared objects, one per combination: both flags
 *   for `true`, each flag the object form sets to `true`, none for `false`, an
 *   omitted field, `{}` and anything else. Never mutate it
 */
export const readTransformFeatures = (
	features: Pick<ObjectFeatures, "transform">,
): TransformFeatures => {
	const { transform } = features;
	if (transform === true) {
		return ALL;
	}
	if (typeof transform !== "object" || transform === null) {
		return NONE;
	}
	return READINGS[
		(transform.turnAndFlip === true ? 1 : 0) |
			(transform.aspectLock === true ? 2 : 0)
	];
};

/**
 * The TransformDoc field names a doc of the type may carry: `rotation` /
 * `flipX` / `flipY` for `turnAndFlip`, `lockAspectRatio` for `aspectLock`.
 *
 * @param features - The type's declaration; only `transform` is read (readTransformFeatures)
 * @returns A shared constant, in TRANSFORM_STYLE_KEYS order, empty for a type
 *   declaring neither; never mutate it
 */
export const collectTransformKeys = (
	features: Pick<ObjectFeatures, "transform">,
): readonly string[] => {
	const { turnAndFlip, aspectLock } = readTransformFeatures(features);
	if (turnAndFlip) {
		return aspectLock ? TRANSFORM_STYLE_KEYS : TURN_AND_FLIP_KEYS;
	}
	return aspectLock ? ASPECT_LOCK_KEYS : [];
};

/**
 * Whether a type is never turned or flipped: one declaring no `turnAndFlip`,
 * so that a selection or a group holding it is neither turned nor flipped.
 * Three geometries are left out whatever they declare: a `"poly"` type turns by
 * moving its points, carrying no turn fields; a `"route"` type (the connector)
 * follows what it joins; and a `"none"` type has no box of its own to turn, a
 * group being turned through what it holds.
 *
 * @param features - The type's declaration; `geometry` and `transform` are read
 */
export const isUnturnableFrame = (
	features: Pick<ObjectFeatures, "geometry" | "transform">,
): boolean =>
	!isPointsGeometry(features.geometry) &&
	features.geometry !== "none" &&
	!readTransformFeatures(features).turnAndFlip;
