// Finds which file in a document's directory is the image a person dropped on the
// viewer, for POST /api/image-src. Only names, sizes and hashes are looked at, and
// nothing but the file's path goes back.

import { createHash } from "node:crypto";
import { createReadStream, type Dirent } from "node:fs";
import { readdir, stat } from "node:fs/promises";
import path from "node:path";
import { pipeline } from "node:stream/promises";

import {
	type DocDirectoryEntry,
	type DocImageFingerprint,
	findDocImageSrc,
} from "@jiscribe/doc";

import { resolveWorkspacePathReal } from "./workspacePaths";

const hashFile = async (filePath: string): Promise<string> => {
	const hash = createHash("sha256");
	await pipeline(createReadStream(filePath), hash);
	return hash.digest("hex");
};

const toEntryKind = (entry: Dirent): DocDirectoryEntry["kind"] => {
	if (entry.isFile()) {
		return "file";
	}
	return entry.isDirectory() ? "directory" : "other";
};

/**
 * Finds the `src` a document is to name a dropped image by.
 *
 * @param workspaceRoot The workspace root (absolute path)
 * @param docPath The document, relative to the workspace root. It need not exist;
 *   it is its directory that is searched
 * @param fingerprint What the viewer says of the dropped file
 * @returns The `src` relative to the document's directory, or null when nothing in
 *   it or below is that file
 * @throws WorkspacePathError When the document or its directory is outside the
 *   workspace, by its path or through a link, and an ENOENT when the directory is
 *   not there
 */
export async function findImageSrc(
	workspaceRoot: string,
	docPath: string,
	fingerprint: DocImageFingerprint,
): Promise<string | null> {
	const docFile = await resolveWorkspacePathReal(workspaceRoot, docPath);
	// Checked on its own as well: a path naming the workspace itself passes above
	// with its parent for a directory, and one through a link can leave and come back
	const docDirectory = await resolveWorkspacePathReal(
		workspaceRoot,
		path.relative(path.resolve(workspaceRoot), path.dirname(docFile)),
	);

	return await findDocImageSrc(fingerprint.fileName, {
		listEntries: async (directorySegments) => {
			const entries = await readdir(
				path.join(docDirectory, ...directorySegments),
				{ withFileTypes: true },
			);
			return entries.map((entry) => ({
				name: entry.name,
				kind: toEntryKind(entry),
			}));
		},
		isWantedFile: async (fileSegments) => {
			const candidateFile = path.join(docDirectory, ...fileSegments);
			// A diagram saved as an image (.jis.png) cannot be a picture in itself
			if (candidateFile === docFile) {
				return false;
			}
			try {
				const { size } = await stat(candidateFile);
				return (
					size === fingerprint.byteLength &&
					(await hashFile(candidateFile)) === fingerprint.sha256
				);
			} catch {
				// Gone since it was listed, or not ours to read
				return false;
			}
		},
	});
}
