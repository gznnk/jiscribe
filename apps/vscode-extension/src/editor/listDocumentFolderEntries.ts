import type { DocDirectoryEntry } from "@jiscribe/doc";
import * as vscode from "vscode";

/** Symbolic links come with a bit of their own on top, which makes them "other". */
const toEntryKind = (fileType: vscode.FileType): DocDirectoryEntry["kind"] => {
	switch (fileType) {
		case vscode.FileType.File:
			return "file";
		case vscode.FileType.Directory:
			return "directory";
		default:
			return "other";
	}
};

/**
 * List one directory of the document's folder, the way the searches of
 * `@jiscribe/doc` read it (`DocImageDirectory.listEntries`).
 *
 * @param documentUri - URI of the edited document, which decides the folder
 * @param directorySegments - the directory's path from that folder; `[]` is the
 *   folder itself
 * @returns rejects when the directory cannot be read, as for a document with no
 *   folder (an untitled one)
 */
export const listDocumentFolderEntries = async (
	documentUri: vscode.Uri,
	directorySegments: readonly string[],
): Promise<DocDirectoryEntry[]> => {
	const entries = await vscode.workspace.fs.readDirectory(
		vscode.Uri.joinPath(documentUri, "..", ...directorySegments),
	);
	return entries.map(([name, fileType]) => ({
		name,
		kind: toEntryKind(fileType),
	}));
};
