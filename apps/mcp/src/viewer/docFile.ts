import type { CanvasDoc } from "@jiscribe/canvas";
import { isSameJsonValue } from "@jiscribe/doc";

/** A document as the text of a file, whether or not the file holds it now */
export type DocFile = {
	text: string;
	/** What the parser made of the text, or what this page made the text from */
	doc: CanvasDoc;
	/** Whether this page made the text, which then has nothing the parser drops */
	isTextMadeHere: boolean;
};

/**
 * Formats a doc as the text of a file, the same way the host's write-back does
 * (doc-tools' serializeCanvasFile)
 */
export const serializeDoc = (doc: CanvasDoc): string =>
	`${JSON.stringify(doc, null, "\t")}\n`;

/** The file a write of this doc makes */
export const createWrittenFile = (doc: CanvasDoc): DocFile => ({
	text: serializeDoc(doc),
	doc,
	isTextMadeHere: true,
});

/**
 * Whether two files draw the same. The docs are compared as well as the texts, which
 * differ all the same when one was not written the way this page writes.
 */
export const isSameDrawing = (left: DocFile, right: DocFile): boolean =>
	left.text === right.text || isSameJsonValue(left.doc, right.doc);
