import type { Dimensions } from "@jiscribe/geometry";

import { decodeImageSize } from "./decodeImageSize";

/** An image's bytes, known to decode, and the size it says it has. */
export type DecodedImage = {
	naturalSize: Dimensions;
	/** The bytes, typed as the MIME type they were decoded as. */
	blob: Blob;
};

/**
 * Types image bytes and decodes them once, to know that they draw and how large.
 *
 * @param bytes - The file's bytes, already read out: a Blob wrapping a File still refers to the file on disk, and can no longer be read once that is moved or changed
 * @param mimeType - What a host serving the file would call it (`resolveDocImageMimeType`). The system may have given the file no type, and an SVG does not decode without one
 * @returns The typed bytes and their size (see decodeImageSize); null when the browser cannot draw them
 */
export const decodeImageAs = async (
	bytes: ArrayBuffer,
	mimeType: string,
): Promise<DecodedImage | null> => {
	const blob = new Blob([bytes], { type: mimeType });
	const objectUrl = URL.createObjectURL(blob);
	const naturalSize = await decodeImageSize(objectUrl);
	URL.revokeObjectURL(objectUrl);
	return naturalSize === null ? null : { naturalSize, blob };
};
