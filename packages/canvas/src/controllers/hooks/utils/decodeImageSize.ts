import type { Dimensions } from "@jiscribe/geometry";

/**
 * Decodes the bytes behind a blob URL the way an `<image>` would, and measures
 * them. An `<img>` rather than `createImageBitmap`, which Chromium refuses an SVG
 * Blob.
 *
 * @param objectUrl - A blob URL whose Blob carries the image's MIME type: the browser sniffs a bitmap without one, but does not decode an SVG
 * @returns The image's own size in px, either side 0 where a browser gives an SVG that states no size none; null when the browser cannot draw the bytes
 */
export const decodeImageSize = async (
	objectUrl: string,
): Promise<Dimensions | null> => {
	try {
		const probe = new Image();
		probe.src = objectUrl;
		await probe.decode();
		return { width: probe.naturalWidth, height: probe.naturalHeight };
	} catch {
		return null;
	}
};
