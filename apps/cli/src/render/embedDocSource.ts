import type { CanvasDoc } from "@jiscribe/doc";
import {
	insertPngTextChunk,
	PNG_SOURCE_KEYWORD,
} from "@jiscribe/doc/png-source";
import { replaceCanvasSourceInSvgText } from "@jiscribe/doc/svg-source";

/**
 * Puts a document into a rendered image as its embedded source, in place of
 * whatever the page embedded.
 *
 * The page embeds the document it drew, and that one carries the background the
 * render painted. The image has to reopen as the document it was made from, so
 * the Node side writes that one over it.
 *
 * @param body - The image as the page produced it. A PNG gains the chunk or has its existing one replaced; an SVG must already carry a `jiscribe:source` element, which the page writes when asked to include the source
 * @param format - Which of the two embeddings `body` takes
 * @param doc - The document to embed, written as `JSON.stringify` gives it — the form the canvas itself embeds
 * @returns The image with `doc` embedded; its pixels and its drawing are untouched
 * @throws When `body` is not a PNG, or is an SVG with no source element to rewrite
 */
export const embedDocSource = (
	body: Buffer,
	format: "png" | "svg",
	doc: CanvasDoc,
): Buffer => {
	const sourceJson = JSON.stringify(doc);
	if (format === "png") {
		return Buffer.from(
			insertPngTextChunk(body, PNG_SOURCE_KEYWORD, sourceJson),
		);
	}
	const svgText = replaceCanvasSourceInSvgText(
		body.toString("utf8"),
		sourceJson,
	);
	if (svgText === null) {
		throw new Error(
			"the rendered SVG carries no jiscribe:source element to write the document into",
		);
	}
	return Buffer.from(svgText, "utf8");
};
