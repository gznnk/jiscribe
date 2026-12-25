import { dirname } from "node:path";

import {
	isPageDocument,
	PAGE_PICTURE_REFUSAL,
	type CanvasDoc,
} from "@jiscribe/doc";
import { IMAGE_SETTLE_DEADLINE_MS } from "@jiscribe/doc-tools/render-settle";

import { renderDoc, type RenderedImage } from "./renderDoc";
import type { RenderOptions } from "./renderOptions";
import { formatWarningLine } from "../reportLines";

/**
 * Draws the document a file holds, as a command does: image `src`s resolve
 * against the file's directory, and every image that could not be drawn is a
 * warning on stderr under the file's name. A warning does not fail the drawing.
 *
 * @param doc - The document read from `filePath`, already parsed and validated
 * @param filePath - The file as named on the command line, not through its links: its directory is what an image `src` is relative to, and it labels the warnings
 * @param options - As for renderDoc
 * @returns What renderDoc returns
 * @throws For a page document, before a browser starts; else as renderDoc does: when no Chromium can be launched, or the page fails to produce an image
 */
export const renderDocForFile = async (
	doc: CanvasDoc,
	filePath: string,
	options: RenderOptions,
): Promise<RenderedImage> => {
	if (isPageDocument(doc)) {
		throw new Error(PAGE_PICTURE_REFUSAL);
	}
	const image = await renderDoc(doc, dirname(filePath), options, (reason) => {
		process.stderr.write(`${formatWarningLine(filePath, reason)}\n`);
	});
	for (const src of image.undecodableImageSources) {
		process.stderr.write(
			`${formatWarningLine(
				filePath,
				`"${src}" is not an image the browser can decode and was drawn as a placeholder`,
			)}\n`,
		);
	}
	if (image.unsettledImageCount > 0) {
		process.stderr.write(
			`${formatWarningLine(
				filePath,
				`${image.unsettledImageCount} image(s) did not load within ${IMAGE_SETTLE_DEADLINE_MS / 1000} s and were drawn as placeholders`,
			)}\n`,
		);
	}
	return image;
};
