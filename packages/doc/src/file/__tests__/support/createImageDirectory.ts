import type {
	DocDirectoryEntry,
	DocImageDirectory,
} from "../../docImageDirectory";

/** A directory tree for a search to walk: a string is a file's contents, null something else, undefined one that cannot be listed. */
export type ImageDirectoryTree = {
	[name: string]: ImageDirectoryTree | string | null | undefined;
};

/** Serves a tree, wanting the files whose contents are "wanted", and records what is listed. */
export const createImageDirectory = (tree: ImageDirectoryTree) => {
	const listedPaths: string[] = [];
	const readNode = (segments: readonly string[]) =>
		segments.reduce<ImageDirectoryTree | string | null | undefined>(
			(node, segment) => (node as ImageDirectoryTree)[segment],
			tree,
		);
	const directory: DocImageDirectory = {
		listEntries: async (segments) => {
			listedPaths.push(segments.join("/"));
			const node = readNode(segments);
			if (typeof node !== "object" || node === null) {
				throw new Error("EACCES");
			}
			return Object.entries(node).map(([name, child]): DocDirectoryEntry => {
				if (typeof child === "string") {
					return { name, kind: "file" };
				}
				return { name, kind: child === null ? "other" : "directory" };
			});
		},
		isWantedFile: async (segments) => readNode(segments) === "wanted",
	};
	return { directory, listedPaths };
};
