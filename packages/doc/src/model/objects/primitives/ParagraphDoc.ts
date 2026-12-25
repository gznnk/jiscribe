import type { CreateObjectType } from "../types/CreateObjectType";
import type { ObjectFeatures } from "../types/ObjectFeatures";

/**
 * One paragraph of a page (PageDoc), which is the only thing it may sit directly
 * in (checkStructure). It has no geometry: the page stacks its paragraphs.
 */
export const ParagraphFeatures = {
	type: "paragraph",
	geometry: "none",
	connectable: false,
	text: "paragraph",
} as const satisfies ObjectFeatures;

/**
 * What a paragraph is, which is what decides how it is drawn (PARAGRAPH_LOOKS).
 *
 * - `title`: the title of the whole document, never numbered.
 * - `heading1` / `heading2` / `heading3`: the headings, outermost first, numbered
 *   when the page says so (`headingNumbers`).
 * - `body`: running text, and what a paragraph without a `kind` is
 *   ({@link DEFAULT_PARAGRAPH_KIND}).
 * - `bullet` / `numbered`: one item of a list, as deep as its `listLevel`. No
 *   object stands for the list: the items following one another are it.
 * - `quote`: a quotation.
 * - `code`: a block of code, a newline in its text being a line of it.
 */
export const ParagraphKinds = [
	"title",
	"heading1",
	"heading2",
	"heading3",
	"body",
	"bullet",
	"numbered",
	"quote",
	"code",
] as const;

/** What a paragraph is (see {@link ParagraphKinds}). */
export type ParagraphKind = (typeof ParagraphKinds)[number];

/** What a paragraph is when it carries no `kind`. */
export const DEFAULT_PARAGRAPH_KIND: ParagraphKind = "body";

/**
 * Type guard for {@link ParagraphKind}.
 *
 * @param value - The value to check; anything but one of the kind names is false, `undefined` included (an absent kind is the caller's to read as {@link DEFAULT_PARAGRAPH_KIND})
 * @returns True if the value is a valid ParagraphKind
 */
export const isParagraphKind = (value: unknown): value is ParagraphKind =>
	ParagraphKinds.includes(value as ParagraphKind);

/**
 * Whether a paragraph of the kind is an item of a list, the kinds `listLevel` is
 * read on.
 *
 * @param kind - A paragraph's `kind`; one that states none is "body", for the caller to fill in
 */
export const isListParagraphKind = (kind: ParagraphKind): boolean =>
	kind === "bullet" || kind === "numbered";

/** The deepest `listLevel` a list item may have, the outermost being 0. */
export const MAX_LIST_LEVEL = 8;

/** Fields specific to a paragraph. */
export type ParagraphExtraDoc = {
	/** What the paragraph is; omitted = {@link DEFAULT_PARAGRAPH_KIND}. */
	kind?: ParagraphKind;
	/**
	 * How deep a list item sits, an integer from 0 (the outermost, and what an
	 * omitted one means) to {@link MAX_LIST_LEVEL}. Accepted on a paragraph that is
	 * no list item too, where nothing reads it.
	 */
	listLevel?: number;
};

// eslint-disable-next-line @typescript-eslint/no-unused-vars
declare const ParagraphDocBrand: unique symbol;

export type ParagraphDoc = CreateObjectType<
	typeof ParagraphFeatures,
	typeof ParagraphDocBrand,
	ParagraphExtraDoc
>;

/**
 * Doc fields paragraph carries beyond the ones its features imply (see
 * ObjectDocDefinition.extraKeys), in the order a paragraph is written in: between
 * the fields every object has (`OBJECT_COMMON_KEYS`) and its `text`.
 */
export const PARAGRAPH_EXTRA_KEYS = [
	"kind",
	"listLevel",
] as const satisfies readonly (keyof ParagraphDoc)[];
