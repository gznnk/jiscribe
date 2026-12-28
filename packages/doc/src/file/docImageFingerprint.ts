/**
 * What a page tells its host about an image file the user handed over, so that the
 * host can recognize the same file on disk without being sent its bytes.
 */
export type DocImageFingerprint = {
	/** The file's own name, without a directory. */
	fileName: string;
	byteLength: number;
	/** SHA-256 of the bytes, as 64 lower-case hex digits. */
	sha256: string;
};

const SHA256_HEX_PATTERN = /^[0-9a-f]{64}$/;

/**
 * Reads a file and takes its fingerprint.
 *
 * @param image - The file as the browser handed it over; read whole into memory
 * @returns The fingerprint; rejects when the file can no longer be read, and in a page that is no secure context, where a browser offers no hashing
 */
export const takeDocImageFingerprint = async (
	image: File,
): Promise<DocImageFingerprint> => {
	const bytes = await image.arrayBuffer();
	const digest = await crypto.subtle.digest("SHA-256", bytes);
	return {
		fileName: image.name,
		byteLength: bytes.byteLength,
		sha256: Array.from(new Uint8Array(digest), (byte) =>
			byte.toString(16).padStart(2, "0"),
		).join(""),
	};
};

/**
 * Whether something that came over a wire is a {@link DocImageFingerprint}, which
 * a host checks before searching with it.
 *
 * @param value - Anything; keys beyond the fingerprint's own are let be
 * @returns False for a negative or fractional length and for a hash spelled in any other way than the type states, too
 */
export const isDocImageFingerprint = (
	value: unknown,
): value is DocImageFingerprint => {
	if (typeof value !== "object" || value === null) {
		return false;
	}
	const { fileName, byteLength, sha256 } = value as Record<string, unknown>;
	return (
		typeof fileName === "string" &&
		Number.isSafeInteger(byteLength) &&
		(byteLength as number) >= 0 &&
		typeof sha256 === "string" &&
		SHA256_HEX_PATTERN.test(sha256)
	);
};
