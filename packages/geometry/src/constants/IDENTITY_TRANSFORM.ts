import type { Transform } from "../types/Transform";

/**
 * The transform of a frame never turned or flipped: rotation 0, scale 1.
 * Frozen and shared, so a reader may compare against it by identity.
 */
export const IDENTITY_TRANSFORM: Readonly<Transform> = Object.freeze({
	rotation: 0,
	scaleX: 1,
	scaleY: 1,
});
