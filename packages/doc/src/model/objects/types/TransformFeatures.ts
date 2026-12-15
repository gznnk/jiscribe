import { isFrameGeometry } from "./GeometryType";
import type { ObjectFeatures } from "./ObjectFeatures";
import {
	ASPECT_LOCK_KEYS,
	TRANSFORM_STYLE_KEYS,
	TURN_AND_FLIP_KEYS,
} from "../base/TransformDoc";

/**
 * What `ObjectFeatures.transform` declares, read as three flags (readTransformFeatures).
 */
export type TransformFeatures = {
	/**
	 * The frame's size may be changed, and a group resized around it scales it.
	 * Without it a frame is moved, never resized (isUnresizableFrame).
	 */
	readonly resize: boolean;
	/**
	 * The doc carries `rotation` / `flipX` / `flipY` and the state `rotation` /
	 * `scaleX` / `scaleY`; the frame is turned and flipped by them. Without it the
	 * frame is never turned or flipped.
	 */
	readonly turnAndFlip: boolean;
	/** The doc and the state carry `lockAspectRatio`, which a resize honours. */
	readonly aspectLock: boolean;
};

/**
 * One frozen reading per combination of the three flags, indexed by
 * `resize | turnAndFlip << 1 | aspectLock << 2`.
 */
const READINGS: readonly TransformFeatures[] = Array.from(
	{ length: 8 },
	(_, index) =>
		Object.freeze({
			resize: (index & 1) !== 0,
			turnAndFlip: (index & 2) !== 0,
			aspectLock: (index & 4) !== 0,
		}),
);

/** The reading of `true`: every flag. */
const ALL = READINGS[7];

/** The reading of an omitted field, `false`, `{}` and anything else: no flag. */
const NONE = READINGS[0];

/**
 * The one reading of `ObjectFeatures.transform`: every reader goes through this
 * rather than testing the field itself, since `true` and the object form spell
 * the same flags differently.
 *
 * @param features - The type's declaration; only `transform` is read, so a
 *   wider features object (or a `Pick` of it) is accepted
 * @returns One of eight frozen shared objects, one per combination: every flag
 *   for `true`, each flag the object form sets to `true`, none for `false`, an
 *   omitted field, `{}` and anything else. An `aspectLock` without `resize` is
 *   read as declared; resolving a definition refuses it (checkTransformFeature).
 *   Never mutate it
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
		(transform.resize === true ? 1 : 0) |
			(transform.turnAndFlip === true ? 2 : 0) |
			(transform.aspectLock === true ? 4 : 0)
	];
};

/**
 * The TransformDoc field names a doc of the type may carry: `rotation` /
 * `flipX` / `flipY` for `turnAndFlip`, `lockAspectRatio` for `aspectLock`;
 * `resize` adds none, the size being the geometry's fields.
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
 * Whether a type is a frame that is never resized: a geometry storing a frame of
 * its own (`"rect"`, `"ellipse"`, `"point"`) without `resize`. It is moved but
 * keeps its size: no resize handle is drawn for it, a stated size is refused,
 * and a group or selection resized around it scales where its centre sits
 * alone. A `"poly"` or `"route"` type resizes by its points and a `"none"` type
 * (the group) by what it holds, so none of them is one, whatever it declares.
 *
 * @param features - The type's declaration; `geometry` and `transform` are read
 */
export const isUnresizableFrame = (
	features: Pick<ObjectFeatures, "geometry" | "transform">,
): boolean =>
	isFrameGeometry(features.geometry) && !readTransformFeatures(features).resize;

/**
 * Whether a type is a frame that is never turned or flipped: a geometry storing
 * a frame of its own (`"rect"`, `"ellipse"`, `"point"`) without `turnAndFlip`.
 * A selection or a group holding one is neither turned nor flipped. A `"poly"`
 * or `"route"` type turns by its points and a `"none"` type (the group) by what
 * it holds, so none of them is one, whatever it declares.
 *
 * @param features - The type's declaration; `geometry` and `transform` are read
 */
export const isUnturnableFrame = (
	features: Pick<ObjectFeatures, "geometry" | "transform">,
): boolean =>
	isFrameGeometry(features.geometry) &&
	!readTransformFeatures(features).turnAndFlip;
