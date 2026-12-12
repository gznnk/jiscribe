/**
 * Gets the resize cursor for a handle, given the shape's rotation and scale.
 *
 * The handle's screen direction is snapped to the nearest 45 degrees and named
 * by one of the four two-way cursors (`ew-resize`, `nwse-resize`, `ns-resize`,
 * `nesw-resize`): a handle is dragged both ways along its axis, so opposite
 * directions share a cursor.
 *
 * @param offset - The handle's direction in the shape's local oriented frame,
 *   in degrees, 0 pointing right and 90 down (screen y grows downward)
 * @param rotation - The shape's rotation in degrees, clockwise; any value,
 *   negative or past 360, is normalized
 * @param scaleX - Horizontal scale; negative mirrors the local direction
 *   horizontally before the rotation is added. Defaults to 1
 * @param scaleY - Vertical scale; negative mirrors the local direction
 *   vertically before the rotation is added. Defaults to 1
 * @returns One of `ew-resize`, `nwse-resize`, `ns-resize` and `nesw-resize`
 *
 * @example
 * ```typescript
 * // Right-center handle of a 45° rotated rectangle
 * getResizeCursorForRotation(0, 45, 1, 1); // "nwse-resize"
 *
 * // Bottom-right corner of a horizontally flipped shape
 * getResizeCursorForRotation(45, 0, -1, 1); // "nesw-resize"
 * ```
 */
export const getResizeCursorForRotation = (
	offset: number,
	rotation: number,
	scaleX: number = 1,
	scaleY: number = 1,
): string => {
	// Apply scale inversions to the local offset angle only,
	// then add back the shape rotation to get the final screen-space angle.
	// Applying to the combined angle (rotation + offset) would give wrong results
	// when rotation ≠ 0.
	let localAngle = offset;

	// If scaleX is negative (horizontal flip), mirror the local angle horizontally
	if (scaleX < 0) {
		localAngle = 180 - localAngle;
	}

	// If scaleY is negative (vertical flip), mirror the local angle vertically
	if (scaleY < 0) {
		localAngle = -localAngle;
	}

	// Opposite directions share a cursor, so the angle is taken modulo 180.
	const axisAngle = (((rotation + localAngle) % 180) + 180) % 180;

	if (axisAngle < 22.5 || axisAngle >= 157.5) {
		return "ew-resize";
	}
	if (axisAngle < 67.5) {
		return "nwse-resize";
	}
	if (axisAngle < 112.5) {
		return "ns-resize";
	}
	return "nesw-resize";
};
