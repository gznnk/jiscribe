import { isPageDocument, type CanvasDoc } from "@jiscribe/doc";

/**
 * JSON text of an empty canvas document — what a new file starts from, and what
 * an existing file with no content yet is treated as.
 */
export const EMPTY_CANVAS_DOC_JSON = JSON.stringify(
	{
		version: 1,
		root: [],
	},
	null,
	2,
);

/**
 * Convert a canvas file's raw text into the document source handed to the Webview.
 *
 * A file created empty in the Explorer (or by `touch`) holds no JSON to parse.
 * Reporting a syntax error there would make "create the file, then draw" a dead
 * end, so treat it as a new document. Nothing is written back for it: the file
 * stays empty on disk until the first edit commits.
 *
 * @param fileText - the file's current text; blank (empty or whitespace only)
 *   yields EMPTY_CANVAS_DOC_JSON
 * @returns fileText itself otherwise; the Webview parses it anyway, so it is
 *   neither validated nor re-indented here
 */
export function toWebviewDocSource(fileText: string): string {
	if (fileText.trim() === "") {
		return EMPTY_CANVAS_DOC_JSON;
	}
	return fileText;
}

/**
 * Whether a document source holds a page of text rather than a drawing
 * (isPageDocument).
 *
 * @param sourceText - `.jis` JSON, taken unvalidated; a text that is no JSON is
 *   none
 */
export function isPageDocSource(sourceText: string): boolean {
	try {
		const doc = JSON.parse(sourceText) as Partial<CanvasDoc> | null;
		return Array.isArray(doc?.root) && isPageDocument(doc as CanvasDoc);
	} catch {
		return false;
	}
}
