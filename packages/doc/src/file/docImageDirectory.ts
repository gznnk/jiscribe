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
 * How many directories a search lists before giving up, so that a document kept at
 * the top of a home directory does not have the whole disk read.
 */
export const MAX_SEARCHED_IMAGE_DIRECTORIES = 2000;

/** An image file met on the walk, one an image object may name. */
export type DocImageFile = {
	/** The directory it lies in, `[]` for the document's own. */
	directorySegments: readonly string[];
	/** Its own name, spelled as the disk has it. */
	name: string;
	/** Its path from the document's directory. */
	src: string;
};

const isSearchedDirectoryName = (directoryName: string): boolean =>
	!directoryName.startsWith(".") && directoryName !== "node_modules";

/**
 * Walks the image files of the document's directory and those below it,
 * breadth-first, each directory in the order the host lists it. Hidden
 * directories, `node_modules` and symbolic links are not entered, and a file
 * whose path could not stand in a `src` is passed over.
 *
 * A directory is listed only once the files of those before it were all taken, so
 * a caller that stops early has no more of the disk read.
 *
 * @param directory - The host's access to the document's directory
 * @returns The files, one by one; at the end, whether directories were left out for {@link MAX_SEARCHED_IMAGE_DIRECTORIES}. Rejects only when the document's own directory cannot be listed: one below it that cannot be is passed over
 */
export async function* walkDocImageFiles(
	directory: Pick<DocImageDirectory, "listEntries">,
): AsyncGenerator<DocImageFile, boolean, undefined> {
	const pendingDirectories: (readonly string[])[] = [[]];
	for (
		let searchedCount = 0;
		searchedCount < pendingDirectories.length;
		searchedCount += 1
	) {
		if (searchedCount === MAX_SEARCHED_IMAGE_DIRECTORIES) {
			return true;
		}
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
		for (const { name, kind } of entries) {
			if (kind === "directory" && isSearchedDirectoryName(name)) {
				pendingDirectories.push([...directorySegments, name]);
			}
			if (kind !== "file" || resolveDocImageMimeType(name) === null) {
				continue;
			}
			const src = [...directorySegments, name].join("/");
			if (splitDocRelativePath(src) !== null) {
				yield { directorySegments, name, src };
			}
		}
	}
	return false;
}
