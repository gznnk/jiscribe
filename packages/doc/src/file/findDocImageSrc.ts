import { type DocImageDirectory, walkDocImageFiles } from "./docImageDirectory";
import { resolveDocImageMimeType } from "./docImageMimeType";

/**
 * Finds the `src` an image object would name a given image file by: the file's
 * path from the document's directory, when it lies in there or below.
 *
 * A browser hands a page a dropped file's name and bytes but never its path, so
 * the host looks for the file instead. Directories are walked breadth-first, so
 * a file beside the document is always found, and found ahead of a copy further
 * down. Hidden directories, `node_modules` and symbolic links are not entered.
 *
 * @param fileName - The image file's own name, without a directory; compared by its letters, whichever way its accents are composed (macOS stores them decomposed)
 * @param directory - The host's access to the document's directory
 * @returns The `src`, spelled as the disk has it; null when no such file is there, when its name could not stand in a `src` or is not one of an image an object may name, and when `MAX_SEARCHED_IMAGE_DIRECTORIES` were listed without finding it. Rejects only when the document's own directory cannot be listed: a directory below it that cannot be is passed over
 */
export const findDocImageSrc = async (
	fileName: string,
	directory: DocImageDirectory,
): Promise<string | null> => {
	if (resolveDocImageMimeType(fileName) === null) {
		return null;
	}
	const wantedName = fileName.normalize("NFC");

	for await (const { directorySegments, name, src } of walkDocImageFiles(
		directory,
	)) {
		if (
			name.normalize("NFC") === wantedName &&
			(await directory.isWantedFile([...directorySegments, name]))
		) {
			return src;
		}
	}
	return null;
};
