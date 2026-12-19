import { isBoolean, isNumber } from "@jiscribe/basic-validators";
import { isTransform, type Transform } from "@jiscribe/geometry";

/**
 * What an object leaving `lockAspectRatio` out resizes as: the two axes free of
 * each other. The reading of an absent flag, stated once for every side that
 * takes it — the style entry that writes the lock, the sidebar's row, and the
 * resize gestures.
 */
export const DEFAULT_LOCK_ASPECT_RATIO: boolean = false;

/** The state field a type declaring `aspectLock` carries (ObjectFeatures.transform). */
export type AspectLockState = {
	/** Lock aspect ratio during resize; absent means {@link DEFAULT_LOCK_ASPECT_RATIO}. */
	lockAspectRatio?: boolean;
};

/**
 * The floors a resize holds a frame to, which any frame state may carry
 * whatever its type declares about its transform.
 */
export type ResizeFloorState = {
	/** Minimum width during transformation. Optional. */
	minWidth?: number;
	/** Minimum height during transformation. Optional. */
	minHeight?: number;
};

/**
 * Transform properties for objects in State layer: geometry's Transform (the
 * `turnAndFlip` fields), the aspect lock and the resize floors together, as a
 * type declaring `transform: true` carries them.
 */
export type TransformState = Transform & AspectLockState & ResizeFloorState;

/**
 * Type guard to check if an object is TransformState.
 *
 * @param obj - The object to check
 * @returns True if the object is TransformState, false otherwise
 */
export const isTransformState = (obj: unknown): obj is TransformState => {
	if (!isTransform(obj)) {
		return false;
	}
	if (
		"lockAspectRatio" in obj &&
		obj.lockAspectRatio !== undefined &&
		!isBoolean(obj.lockAspectRatio)
	) {
		return false;
	}
	// minWidth / minHeight are optional numbers on the type. Keep the guard in sync
	// with the declared shape so a clipboard-pasted `minWidth: "…"` cannot slip
	// through this boundary as an ostensibly valid TransformState.
	if (
		"minWidth" in obj &&
		obj.minWidth !== undefined &&
		!isNumber(obj.minWidth)
	) {
		return false;
	}
	if (
		"minHeight" in obj &&
		obj.minHeight !== undefined &&
		!isNumber(obj.minHeight)
	) {
		return false;
	}
	return true;
};
