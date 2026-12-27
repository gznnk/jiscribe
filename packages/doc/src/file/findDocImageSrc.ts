import { resolveDocImageMimeType } from "./docImageMimeType";
import { splitDocRelativePath } from "./docRelativePath";

/** One entry of a directory the search looks into. */
export type DocDirectoryEntry = {
	/** The entry's own name, spelled as the disk has it. */
	name: string;
	/** `"other"` for what the search leaves alone: symbolic links, sockets and the like. */
	kind: "file" | "directory" | "other";
};

/**
 * What a host lends the search of the document's directory, so that the search
 * itself reads no file system. Paths are segments relative to that directory.
 */
export type DocImageDirectory = {
	/** Lists one directory, `[]` naming the document's own; rejects when it cannot be read. */
	listEntries: (
		directorySegments: readonly string[],
	) => Promise<readonly DocDirectoryEntry[]>;
	/**
	 * Whether the file holds the very image looked for. Asked only of files
	 * bearing its name; answers false for one that cannot be read.
	 */
	isWantedFile: (fileSegments: readonly string[]) => Promise<boolean>;
};

/**
 * How many directories the search lists before giving up, so that a document
 * kept at the top of a home directory does not have the whole disk read.
 */
export const MAX_SEARCHED_IMAGE_DIRECTORIES = 2000;

const isSearchedDirectoryName = (directoryName: string): boolean =>
	!directoryName.startsWith(".") && directoryName !== "node_modules";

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
 * @returns The `src`, spelled as the disk has it; null when no such file is there, when its name could not stand in a `src` or is not one of an image an object may name, and when {@link MAX_SEARCHED_IMAGE_DIRECTORIES} were listed without finding it. Rejects only when the document's own directory cannot be listed: a directory below it that cannot be is passed over
 */
export const findDocImageSrc = async (
	fileName: string,
	directory: DocImageDirectory,
): Promise<string | null> => {
	if (resolveDocImageMimeType(fileName) === null) {
		return null;
	}
	const wantedName = fileName.normalize("NFC");

	const pendingDirectories: (readonly string[])[] = [[]];
	for (
		let searchedCount = 0;
		searchedCount < pendingDirectories.length &&
		searchedCount < MAX_SEARCHED_IMAGE_DIRECTORIES;
		searchedCount += 1
	) {
		const directorySegments = pendingDirectories[searchedCount];
		let entries: readonly DocDirectoryEntry[];
		try {
			entries = await directory.listEntries(directorySegments);
		} catch (error) {
			if (directorySegments.length === 0) {
				throw error;
			}
			continue;
		}
		for (const entry of entries) {
			const entrySegments = [...directorySegments, entry.name];
			if (entry.kind === "directory") {
				if (isSearchedDirectoryName(entry.name)) {
					pendingDirectories.push(entrySegments);
				}
				continue;
			}
			if (entry.kind !== "file" || entry.name.normalize("NFC") !== wantedName) {
				continue;
			}
			const src = entrySegments.join("/");
			if (
				splitDocRelativePath(src) !== null &&
				(await directory.isWantedFile(entrySegments))
			) {
				return src;
			}
		}
	}
	return null;
};
