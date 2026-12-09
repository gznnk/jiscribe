import { readFileSync } from "node:fs";
import { extname } from "node:path";

import { PNG_SOURCE_KEYWORD, readPngTextChunk } from "@jiscribe/doc/png-source";
import { extractCanvasSourceFromSvgText } from "@jiscribe/doc/svg-source";

/** Which image format a path names by its extension, or null for any other file. */
const docImageKindOf = (file: string): "png" | "svg" | null => {
	const extension = extname(file).toLowerCase();
	if (extension === ".png") {
		return "png";
	}
	return extension === ".svg" ? "svg" : null;
};

/**
 * Whether a path names an image a document may be embedded in, judged by the
 * extension alone.
 *
 * @param file - Path as given on the command line; only its extension is read (`.png` or `.svg`, case ignored), so `fig.png` counts as much as `fig.jis.png`, and the file need not exist
 */
export const isDocImagePath = (file: string): boolean =>
	docImageKindOf(file) !== null;

/**
 * Reads a document's text from the file a command was pointed at: the file
 * itself, or, for an image, the document embedded in it by `render` or by an
 * editor's export.
 *
 * The extension decides which, never the content: a `.png` / `.svg` is only ever
 * read for its embedded document, so a picture with none is an error instead of
 * being handed to the JSON parser as bytes.
 *
 * @param file - Path to read. `.png` is read for its `jiscribe` iTXt chunk, `.svg` for its `jiscribe:source` element; any other extension is read whole as UTF-8
 * @returns The document as text, not yet parsed or validated — an embedded document is outside input like any other
 * @throws When the file cannot be read (the `node:fs` error), or an image carries no embedded document
 */
export const readDocText = (file: string): string => {
	const imageKind = docImageKindOf(file);
	if (imageKind === null) {
		return readFileSync(file, "utf8");
	}
	const embeddedText =
		imageKind === "png"
			? readPngTextChunk(readFileSync(file), PNG_SOURCE_KEYWORD)
			: extractCanvasSourceFromSvgText(readFileSync(file, "utf8"));
	if (embeddedText === null) {
		throw new Error(
			`no jiscribe document is embedded in this .${imageKind} (one is written by "jiscribe render" and by an editor's export, unless it was asked to leave the document out)`,
		);
	}
	return embeddedText;
};
