/** A 1x1 PNG: an image file to start from, before anything draws it */
export const ONE_PIXEL_PNG = Buffer.from(
	"iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
	"base64",
);

/**
 * The width a PNG's IHDR chunk gives.
 *
 * @param png A whole PNG file; anything shorter than its IHDR throws
 * @returns The width in pixels
 */
export const readPngWidth = (png: Buffer): number => png.readUInt32BE(16);
