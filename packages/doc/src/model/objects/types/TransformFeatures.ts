import type { GeometryType } from "./GeometryType";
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
	 * `scaleX` / `scaleY`; the frame is turned and flipped by them. Without it the
	 * frame is never turned or flipped.
	 */
	readonly turnAndFlip: boolean;
	/** The doc and the state carry `lockAspectRatio`. */
	readonly aspectLock: boolean;
};

const BOTH: TransformFeatures = Object.freeze({
	turnAndFlip: true,
	aspectLock: true,
});
const TURN_AND_FLIP_ONLY: TransformFeatures = Object.freeze({
	turnAndFlip: true,
	aspectLock: false,
});
const ASPECT_LOCK_ONLY: TransformFeatures = Object.freeze({
	turnAndFlip: false,
	aspectLock: true,
});
const NEITHER: TransformFeatures = Object.freeze({
	turnAndFlip: false,
	aspectLock: false,
});

/**
 * The one reading of `ObjectFeatures.transform`: every reader goes through this
 * rather than testing the field itself, since `true` and the object form spell
 * the same flags differently.
 *
 * @param features - The type's declaration; only `transform` is read, so a
 *   wider features object (or a `Pick` of it) is accepted
 * @returns One of four frozen shared objects: both flags for `true`, each flag
 *   the object form sets to `true`, neither for `false`, an omitted field, `{}`
 *   and anything else; never mutate it
 */
export const readTransformFeatures = (
	features: Pick<ObjectFeatures, "transform">,
): TransformFeatures => {
	const { transform } = features;
	if (transform === true) {
		return BOTH;
	}
	if (typeof transform !== "object" || transform === null) {
		return NEITHER;
	}
	const turnAndFlip = transform.turnAndFlip === true;
	const aspectLock = transform.aspectLock === true;
	if (turnAndFlip) {
		return aspectLock ? BOTH : TURN_AND_FLIP_ONLY;
	}
	return aspectLock ? ASPECT_LOCK_ONLY : NEITHER;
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

/** The geometries that store a frame of their own. */
const FRAME_GEOMETRIES: ReadonlySet<GeometryType> = new Set([
	"rect",
	"ellipse",
	"point",
]);

/**
 * Whether a type is a frame that is never turned or flipped: a geometry storing
 * a frame of its own (`"rect"`, `"ellipse"`, `"point"`) without `turnAndFlip`.
 * A selection or a group holding one is neither turned nor flipped. A `"poly"`
 * type turns by its points and a `"none"` type (the group) by what it holds,
 * so neither is one, whatever it declares.
 *
 * @param features - The type's declaration; `geometry` and `transform` are read
 */
export const isUnturnableFrame = (
	features: Pick<ObjectFeatures, "geometry" | "transform">,
): boolean =>
	FRAME_GEOMETRIES.has(features.geometry) &&
	!readTransformFeatures(features).turnAndFlip;
