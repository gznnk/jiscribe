import type {
	CanvasDoc,
	ObjectDoc,
	PageDoc,
	ParagraphDoc,
} from "@jiscribe/doc";

/** A paragraph as a file holds one: a field that is not given is left out of it. */
export const createParagraph = (
	id: string,
	fields: Partial<Pick<ParagraphDoc, "kind" | "listLevel" | "text">> = {},
): ParagraphDoc => ({ id, type: "paragraph", ...fields }) as ParagraphDoc;

/** An object of a type the page does not know, `type` being any string. */
export const createUnknownBlock = (id: string, type: string): ObjectDoc =>
	({ id, type, amount: 3 }) as unknown as ObjectDoc;

export const createPageDoc = (
	children: ObjectDoc[],
	fields: Partial<Pick<PageDoc, "headingNumbers">> = {},
): PageDoc => ({ id: "page", type: "page", ...fields, children }) as PageDoc;

/** The file whose root the page is. */
export const createPageFile = (page: PageDoc): CanvasDoc => ({
	version: 1,
	root: [page],
});

/** The file whose page holds the blocks (createPageFile, createPageDoc). */
export const createFileOfBlocks = (
	...page: Parameters<typeof createPageDoc>
): CanvasDoc => createPageFile(createPageDoc(...page));
