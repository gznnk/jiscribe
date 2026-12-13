// Schemes whose documents are read-only stand-ins for a file, not the file
// itself: both sides of a git diff carry the working copy's name, so a `.jis`
// under review would otherwise be validated — and reported — a second time, and
// opened in an editor whose edits cannot be written anywhere.
// Named individually rather than as an allow-list of editable schemes because
// this extension supports virtual workspaces (package.json's
// `capabilities.virtualWorkspaces`), where the scheme belongs to whichever
// filesystem provider is mounted and cannot be enumerated here.
const READ_ONLY_DOCUMENT_SCHEMES = new Set(["git", "gitlens", "vscode-scm"]);

/**
 * Whether a document under this URI scheme is a read-only stand-in for a file
 * (a side of a git diff and the like) rather than the file itself.
 *
 * @param scheme - `vscode.Uri.scheme`, compared case-sensitively; `file`,
 *   `untitled` and a virtual workspace's own scheme return false
 */
export function isReadOnlyDocumentScheme(scheme: string): boolean {
	return READ_ONLY_DOCUMENT_SCHEMES.has(scheme);
}
