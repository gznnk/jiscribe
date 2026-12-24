// Reads the image files an image shape points at, through the host's
// `GET /api/file`.
//
// The canvas hands over the `src` string as the doc wrote it and leaves resolving
// it to the host; what "relative to the document's directory and inside it" means
// is `splitDocRelativePath`, shared with every other host.

import { splitDocRelativePath } from "@jiscribe/doc";

import { buildFileApiUrl } from "../shared/fileApiRoute";

/**
 * The segments of the directory the open `.jis` sits in, which an image `src` is
 * joined onto. The path the host sends is workspace-relative and `/`-separated, so
 * dropping the file name is the whole of it — a file at the workspace root yields no
 * segments. In this host that is the normal case, the workspace root being the
 * opened file's own directory (`open_canvas` in `../server.ts`), so the result is
 * usually empty
 */
const toDocDirSegments = (docRelPath: string): readonly string[] =>
	docRelPath.split("/").slice(0, -1);

/**
 * Builds a resolver reading an image `src` joined onto a directory, through the
 * URL the caller builds for the joined path.
 *
 * @param docDirSegments The directory's segments, relative to what the URL's
 *   path is read against
 * @param buildUrl The URL to fetch one joined path from
 */
const createImageResolver =
	(
		docDirSegments: readonly string[],
		buildUrl: (relPath: string) => string,
	): ((src: string) => Promise<Blob>) =>
	async (src: string): Promise<Blob> => {
		const srcSegments = splitDocRelativePath(src);
		if (srcSegments === null) {
			throw new Error(
				`an image src has to be a path relative to the diagram's own directory: ${src}`,
			);
		}
		const relPath = [...docDirSegments, ...srcSegments].join("/");
		const response = await fetch(buildUrl(relPath));
		if (!response.ok) {
			throw new Error(
				`could not read the image ${relPath}: ${response.status} ${response.statusText}`,
			);
		}
		return await response.blob();
	};

/**
 * Builds the image resolver the canvas is given for one open document.
 *
 * @param docRelPath Workspace-relative path of the open `.jis`, exactly as the host
 *   sent it on the `openCanvas` frame. Its directory is what a `src` is relative to
 * @returns A resolver taking an image shape's raw `src` and answering with its
 *   bytes. It rejects when the `src` breaks the document-relative rule, and when the
 *   host does not hand the file back (missing, outside the workspace, or not an
 *   image it serves)
 */
export function createDocImageResolver(
	docRelPath: string,
): (src: string) => Promise<Blob> {
	return createImageResolver(toDocDirSegments(docRelPath), (relPath) =>
		buildFileApiUrl(relPath),
	);
}

/**
 * Builds the image resolver for a document drawn into an image for a document
 * tool, whose `src`s are relative to that image's own directory: the one the
 * host's draw grant names.
 *
 * @param drawGrant The grant the drawDoc request carried; the host reads under
 *   its directory only while that draw is in the air
 * @returns A resolver as createDocImageResolver's, which also rejects once the
 *   grant has expired
 */
export function createDrawGrantImageResolver(
	drawGrant: string,
): (src: string) => Promise<Blob> {
	return createImageResolver([], (relPath) =>
		buildFileApiUrl(relPath, drawGrant),
	);
}
