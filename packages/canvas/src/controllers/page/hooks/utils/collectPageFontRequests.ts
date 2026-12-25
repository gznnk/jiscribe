import type { PageDoc, ParagraphDoc } from "@jiscribe/doc";
import {
	calcParagraphMarkers,
	DEFAULT_PARAGRAPH_KIND,
	ParagraphFeatures,
	richTextToPlain,
} from "@jiscribe/doc";

import type { DocFontRequest } from "../../../utils/createDocFontRequestCollector";
import { createDocFontRequestCollector } from "../../../utils/createDocFontRequestCollector";
import { resolveParagraphFace } from "../../resolveParagraphFace";

/**
 * The faces a page is drawn in, with the characters each one draws: the text of its
 * paragraphs, the marks and numbers before them, and the type names of the blocks it does
 * not know.
 *
 * @returns One request per distinct face, in first-seen order; `[]` for a page with no
 *   text
 */
export const collectPageFontRequests = ({
	children,
	headingNumbers = false,
}: PageDoc): DocFontRequest[] => {
	const collector = createDocFontRequestCollector();
	const paragraphs = children.map((block) =>
		block.type === ParagraphFeatures.type ? (block as ParagraphDoc) : null,
	);
	const markers = calcParagraphMarkers(paragraphs, headingNumbers);

	paragraphs.forEach((paragraph, index) => {
		if (paragraph === null) {
			collector.addText(
				resolveParagraphFace(DEFAULT_PARAGRAPH_KIND),
				children[index].type,
			);
			return;
		}
		const { kind = DEFAULT_PARAGRAPH_KIND, text = "" } = paragraph;
		const face = resolveParagraphFace(kind);
		collector.addText(face, markers[index] ?? "");
		// A block of code is drawn in one face, whatever its runs set.
		collector.addRichText(face, kind === "code" ? richTextToPlain(text) : text);
	});
	return collector.readRequests();
};
