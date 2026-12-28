import {
	type DocImageDirectory,
	type DocImageFile,
	walkDocImageFiles,
} from "./docImageDirectory";

/** The images a document can name, as {@link listDocImageSrcs} found them. */
export type DocImageSrcList = {
	/** Each file's path from the document's directory, spelled as the disk has it. */
	srcs: string[];
	/** Whether directories were left unread for being too many, so that `srcs` may miss some. */
	isTruncated: boolean;
};

/** Orders by code unit, the same in every locale. */
const compareCodeUnits = (first: string, second: string): number => {
	if (first === second) {
		return 0;
	}
	return first < second ? -1 : 1;
};

/**
 * Lists the image files a document can name: those in its directory and below it,
 * for a host to offer as a choice. The directories searched are the ones
 * `findDocImageSrc` searches.
 *
 * @param directory - The host's access to the document's directory. The document itself is listed too when it is an image (`.jis.png`); leaving it out is the host's
 * @returns The files nearest the document first, then by directory path and by name, both compared by code unit; `isTruncated` once `MAX_SEARCHED_IMAGE_DIRECTORIES` were listed and more were left. Rejects only when the document's own directory cannot be listed: a directory below it that cannot be is passed over
 */
export const listDocImageSrcs = async (
	directory: Pick<DocImageDirectory, "listEntries">,
): Promise<DocImageSrcList> => {
	const imageFiles: (DocImageFile & { directoryPath: string })[] = [];
	const walk = walkDocImageFiles(directory);
	let step = await walk.next();
	while (!step.done) {
		imageFiles.push({
			...step.value,
			directoryPath: step.value.directorySegments.join("/"),
		});
		step = await walk.next();
	}
	imageFiles.sort(
		(first, second) =>
			first.directorySegments.length - second.directorySegments.length ||
			compareCodeUnits(first.directoryPath, second.directoryPath) ||
			compareCodeUnits(first.name, second.name),
	);
	return { srcs: imageFiles.map(({ src }) => src), isTruncated: step.value };
};
