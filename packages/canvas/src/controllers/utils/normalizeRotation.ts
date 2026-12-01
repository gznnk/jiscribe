import { normalizeDocRotation } from "@jiscribe/doc/rules/rounding/roundDocNumbers";

/**
 * Normalizes a rotation angle to the 0-360 degree range and rounds it to the
 * configured precision, as the doc stores it (see normalizeDocRotation).
 *
 * @param degrees - The angle to normalize (in degrees)
 * @returns The angle normalized to the 0-360 degree range and rounded
 */
export function normalizeRotation(degrees: number): number {
	return normalizeDocRotation(degrees);
}
