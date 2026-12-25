import type { ParagraphKind } from "@jiscribe/doc";
import {
	DEFAULT_FONT_FAMILY,
	PARAGRAPH_LOOKS,
	resolveRunFontFamily,
	TEXT_STYLE_FALLBACK,
} from "@jiscribe/doc";

import type { DocFontFace } from "../utils/createDocFontRequestCollector";

/**
 * The face one kind of paragraph is drawn in wherever its runs set nothing of their own:
 * the CSS of the page and the fonts it waits for both take it from here.
 */
export const resolveParagraphFace = (kind: ParagraphKind): DocFontFace => ({
	fontStyle: TEXT_STYLE_FALLBACK.fontStyle,
	fontWeight: PARAGRAPH_LOOKS[kind].isBold
		? "bold"
		: TEXT_STYLE_FALLBACK.fontWeight,
	fontFamily: resolveRunFontFamily(
		kind === "code" ? { code: true } : {},
		DEFAULT_FONT_FAMILY,
	),
});
