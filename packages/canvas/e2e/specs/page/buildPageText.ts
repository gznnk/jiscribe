import type { PageDoc, ParagraphDoc } from "@jiscribe/doc";

/** A paragraph as a spec writes it; `id` and `type` are filled in. */
export type PageParagraph = Pick<ParagraphDoc, "kind" | "listLevel" | "text">;

/**
 * A page document as `.jis.json` text. Its blocks are called `p0`, `p1` and so on.
 *
 * @param blocks - Paragraphs, or a block of another type spelled out
 * @param fields - What the page and the file around it say besides
 */
export const buildPageText = (
	blocks: readonly (PageParagraph | { type: string })[],
	{
		background,
		headingNumbers,
	}: { background?: string } & Pick<PageDoc, "headingNumbers"> = {},
): string =>
	JSON.stringify({
		version: 1,
		background,
		root: [
			{
				id: "page",
				type: "page",
				headingNumbers,
				children: blocks.map((block, index) => ({
					id: `p${index}`,
					type: "paragraph",
					...block,
				})),
			},
		],
	});

/** A page several times as long as the window, its paragraphs reading "line 0" and so on. */
export const buildLongPageText = (lineCount = 120): string =>
	buildPageText(
		Array.from({ length: lineCount }, (_, index) => ({
			text: `line ${index}`,
		})),
	);
