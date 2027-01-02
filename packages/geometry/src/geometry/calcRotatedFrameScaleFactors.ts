/** What a rotated frame's own width and height are multiplied by under an axis-aligned stretch. */
export type RotatedFrameScaleFactors = {
	/** Factor for the frame's own width, its extent along its rotated x axis. */
	widthFactor: number;
	/** Factor for the frame's own height, its extent along its rotated y axis. */
	heightFactor: number;
};

/**
 * The factors a frame rotated by `angleRad` takes when the space it sits in is stretched
 * by `factorX` / `factorY` along the axes it is rotated from: each is the length the
 * frame's own unit axis is stretched to. They are (factorX, factorY) at 0 and π,
 * (factorY, factorX) at ±π/2 — at those angles only up to float noise in the cosine,
 * so a caller wanting them exact special-cases them — and in between an approximation:
 * a frame stretched unevenly off its own axes would shear, which a frame cannot hold.
 * This is how a group's rotated child is resized with the group.
 *
 * @param angleRad - The frame's rotation in radians, clockwise in screen coordinates (y down), relative to the axes the stretch runs along; any value, the sign and whole turns having no bearing on the factors
 * @param factorX - Stretch along the x axis, a multiplier (1 leaves it as it is), not a flip flag; a negative one reads as its magnitude
 * @param factorY - Stretch along the y axis, as `factorX`
 * @returns The two factors, never negative
 */
export const calcRotatedFrameScaleFactors = (
	angleRad: number,
	factorX: number,
	factorY: number,
): RotatedFrameScaleFactors => {
	const cos = Math.cos(angleRad);
	const sin = Math.sin(angleRad);
	// Not Math.hypot, which can differ in the last bit: sizes the canvas has already
	// saved through this formula must come out the same.
	const widthX = factorX * cos;
	const widthY = factorY * sin;
	const heightX = factorX * -sin;
	const heightY = factorY * cos;
	return {
		widthFactor: Math.sqrt(widthX * widthX + widthY * widthY),
		heightFactor: Math.sqrt(heightX * heightX + heightY * heightY),
	};
};
