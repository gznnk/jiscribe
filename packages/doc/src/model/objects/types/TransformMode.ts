import type { ObjectFeatures } from "./ObjectFeatures";
import { TRANSFORM_STYLE_KEYS, type TransformDoc } from "../base/TransformDoc";
import { exhaustiveKeysOf } from "../utils/exhaustiveKeys";

/**
 * What `ObjectFeatures.transform` declares, read as one of two modes: `"free"`, a
 * frame turned and flipped by its doc, and `"identity"`, a frame never turned or
 * flipped (see ObjectFeatures.transform).
 */
export type TransformMode = "free" | "identity";

/**
 * The fields that turn or flip a frame, which a type of mode `"identity"` never
 * carries in its doc: TransformDoc less `lockAspectRatio`.
 */
export const TURN_AND_FLIP_KEYS = exhaustiveKeysOf<
	Omit<TransformDoc, "lockAspectRatio">
>()(["rotation", "flipX", "flipY"] as const);

/** The TransformDoc fields an `"identity"` type keeps: the aspect lock alone. */
const IDENTITY_TRANSFORM_KEYS = exhaustiveKeysOf<
	Pick<TransformDoc, "lockAspectRatio">
>()(["lockAspectRatio"] as const);

/**
 * The one reading of `ObjectFeatures.transform`: every reader goes through this
 * rather than testing the field itself, since `"identity"` is truthy and `true`
 * is an older spelling of `"free"`.
 *
 * @param features - The type's declaration; only `transform` is read
 * @returns `"free"` for `"free"` and `true`, `"identity"` for `"identity"`, and
 *   undefined for `false`, an omitted field and anything else
 */
export const readTransformMode = (
	features: Pick<ObjectFeatures, "transform">,
): TransformMode | undefined => {
	const { transform } = features;
	if (transform === true || transform === "free") {
		return "free";
	}
	return transform === "identity" ? "identity" : undefined;
};

/**
 * The TransformDoc field names a doc of the type may carry: all of
 * TRANSFORM_STYLE_KEYS for `"free"`, `lockAspectRatio` alone for `"identity"`,
 * none for a type without a transform.
 *
 * @param features - The type's declaration; only `transform` is read (readTransformMode)
 * @returns A shared constant, in TRANSFORM_STYLE_KEYS order; never mutate it
 */
export const collectTransformKeys = (
	features: Pick<ObjectFeatures, "transform">,
): readonly string[] => {
	switch (readTransformMode(features)) {
		case "free":
			return TRANSFORM_STYLE_KEYS;
		case "identity":
			return IDENTITY_TRANSFORM_KEYS;
		default:
			return [];
	}
};
