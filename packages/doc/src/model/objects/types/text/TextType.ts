import { TEXT_INLINE_STYLE_KEYS } from "./InlineTextStyle";
import { TEXT_BASE_STYLE_KEYS } from "./TextBaseStyle";
import { TEXT_EMPHASIS_STYLE_KEYS } from "./TextEmphasisStyle";
import type { TextSlotStyle } from "./TextSlot";
import { TEXT_BLOCK_STYLE_KEYS } from "./TextSlot";

/**
 * How a type holds its text — the value of `ObjectFeatures.text`, which a type
 * holding no text leaves out. Not the kinds of the `text` object, which are its
 * layouts (TextLayout).
 * - 'body': One body on the object itself (root-form doc, TextStyleDoc). The
 *   body may be styled in runs and takes the slot's whole typography.
 * - 'source': The same single body, written in a language the shape renders
 *   itself (SourceTextStyleDoc). A plain string only, and no emphasis
 *   typography, both being what the language's own syntax carries.
 * - 'label': The same single body as 'body', as a caption sized from its own
 *   text (LabelTextStyleDoc) rather than laid out inside the box. The core hangs
 *   it below the box (calcLabelTextRegion) unless the type's UI definition
 *   places it itself; the doc declares no region either way, and the body takes
 *   no `verticalAlign`, having no box of fixed height to move through.
 * - 'innerLabel': A caption sized from its own text like 'label', placed by the
 *   shape on itself — inside its box, over its own fill (InnerLabelTextStyleDoc).
 *   It has no default place, so the UI definition always places it, and no
 *   `labelFill`, there being no lines under it to knock out.
 * - 'slots': Named slots (keyed-form doc), each a TextSlot styled on its own;
 *   the slot set is closed and spelled out by the type.
 * - 'pathLabel': A caption placed along a path: one body, styled in runs like
 *   'body', held in the doc's nested `label` together with its place on the
 *   path and the style of the box drawn around it. It takes the caption's
 *   style set (no `verticalAlign`, its box being sized from its text). The
 *   connector's, and no other type's: its place is worked out from the
 *   connector's routed path.
 * - 'paragraph': The same single body as 'body', as one paragraph of a page
 *   (ParagraphTextDoc). The paragraph's `kind` decides how large its text is and
 *   in which font it is drawn, so the object carries no style field at all, and
 *   its runs none for those two (PARAGRAPH_TEXT_RUN_KEYS). The built-in
 *   paragraph's, and no other type's.
 */
export type TextType =
	| "body"
	| "source"
	| "label"
	| "innerLabel"
	| "slots"
	| "pathLabel"
	| "paragraph";

/**
 * Whether the type holds its text as a caption sized from its own text — `"label"`
 * and `"innerLabel"` alike: a single body on the object, on a `"rect"` geometry,
 * whose doc declares no region and which the canvas places. Which style fields
 * the caption takes is not asked through this but through {@link textStyleKeysOf},
 * a `"pathLabel"` text sharing the caption's set without being one.
 *
 * @param textType - The type's `ObjectFeatures.text`; `undefined`, which is a
 *   type holding no text at all, is false
 * @returns True for `"label"` and `"innerLabel"`, false for every other text type (`"pathLabel"` included, its place lying on a path rather than under a box) and `undefined`
 */
export const isCaptionText = (textType: TextType | undefined): boolean =>
	textType === "label" || textType === "innerLabel";

/**
 * Whether the type's caption carries `labelFill`, the color painted behind it to
 * knock out the lines running under it. Only a `"label"` caption does; an
 * `"innerLabel"` one sits on the shape's own fill.
 *
 * @param textType - The type's `ObjectFeatures.text`; `undefined`, which is a
 *   type holding no text at all, is false
 * @returns True for `"label"` only, `"pathLabel"` included among the false, its box being styled through its own fields; see {@link isCaptionText} for the question both caption types answer
 */
export const hasLabelFill = (textType: TextType | undefined): boolean =>
	textType === "label";

/**
 * Whether the type holds its text as one body on the object itself rather than in
 * named slots — the root-form docs, `"body"`, `"source"`, `"label"`, `"innerLabel"`
 * and `"paragraph"` alike. Every side
 * asking "is there a single text here to read, write or place" asks it through
 * this, so the two cannot drift apart on the question.
 *
 * @param textType - The type's `ObjectFeatures.text`; `undefined`, which is a
 *   type holding no text at all, is false
 * @returns True for `"body"`, `"source"`, `"label"`, `"innerLabel"` and `"paragraph"`, false for `"slots"`, `"pathLabel"` (held in the nested `label`, not on the object) and `undefined`
 */
export const isSingleBodyText = (textType: TextType | undefined): boolean =>
	textType === "body" ||
	textType === "source" ||
	textType === "paragraph" ||
	isCaptionText(textType);

/**
 * The block alignment of a text whose box is sized from the text itself: no
 * `verticalAlign`, there being no slack above or below for the block to be placed in.
 */
const SELF_SIZED_TEXT_BLOCK_STYLE_KEYS = ["textAlign"] as const;

/**
 * The style fields each text type accepts, in the order `TEXT_SLOT_STYLE_KEYS`
 * declares them: the one place a type's style set is written, which
 * {@link textStyleKeysOf} answers from and the doc types, validators and
 * defaults of a type that holds less than the whole set derive theirs from
 * ({@link TextStyleKeyOf}).
 *
 * - `"source"`: the whole set less the emphasis half (`TEXT_EMPHASIS_STYLE_KEYS`),
 *   its body being written in a language whose own syntax sets those; a value
 *   set on both sides would leave the document saying one thing and the drawing
 *   showing another.
 * - `"label"` / `"innerLabel"` / `"pathLabel"`: the whole set less
 *   `verticalAlign`, the box being sized from the text.
 * - `"paragraph"`: none, the look of the whole text following from the
 *   paragraph's `kind`.
 */
export const TEXT_STYLE_KEYS_BY_TYPE = {
	body: [...TEXT_BLOCK_STYLE_KEYS, ...TEXT_INLINE_STYLE_KEYS],
	source: [...TEXT_BLOCK_STYLE_KEYS, ...TEXT_BASE_STYLE_KEYS],
	label: [...SELF_SIZED_TEXT_BLOCK_STYLE_KEYS, ...TEXT_INLINE_STYLE_KEYS],
	innerLabel: [...SELF_SIZED_TEXT_BLOCK_STYLE_KEYS, ...TEXT_INLINE_STYLE_KEYS],
	slots: [...TEXT_BLOCK_STYLE_KEYS, ...TEXT_INLINE_STYLE_KEYS],
	pathLabel: [...SELF_SIZED_TEXT_BLOCK_STYLE_KEYS, ...TEXT_INLINE_STYLE_KEYS],
	paragraph: [],
} as const satisfies Record<TextType, readonly (keyof TextSlotStyle)[]>;

/**
 * The style field names a text of type `TType` accepts
 * ({@link TEXT_STYLE_KEYS_BY_TYPE}), for typing a doc, a validator table or a
 * defaults object by them.
 *
 * @template TType - The text type whose row is read
 */
export type TextStyleKeyOf<TType extends TextType> =
	(typeof TEXT_STYLE_KEYS_BY_TYPE)[TType][number];

/**
 * The style fields a text of this type accepts ({@link TEXT_STYLE_KEYS_BY_TYPE}),
 * in the order `TEXT_SLOT_STYLE_KEYS` declares them. The single answer every side
 * that admits, writes or reads a text style goes through, so what `setStyle` lets
 * through cannot drift from what a doc of the type may hold.
 *
 * @param textType - The type's `ObjectFeatures.text`; `undefined`, which is a
 *   type holding no text at all, yields an empty array
 * @returns The accepted field names, a fresh array the caller may keep
 */
export const textStyleKeysOf = (
	textType: TextType | undefined,
): (keyof TextSlotStyle)[] =>
	textType === undefined ? [] : [...TEXT_STYLE_KEYS_BY_TYPE[textType]];

/**
 * Whether a text of this type takes any of the emphasis fields — bold, italic and
 * the decoration lines (`TEXT_EMPHASIS_STYLE_KEYS`) — for the whole of it. A
 * `"paragraph"` text takes them on its runs alone.
 *
 * @param textType - The type's `ObjectFeatures.text`; `undefined`, which is a
 *   type holding no text at all, is false
 * @returns True for `"body"`, `"label"`, `"innerLabel"`, `"slots"` and `"pathLabel"`, false for `"source"`, `"paragraph"` and `undefined`
 */
export const acceptsTextEmphasisStyle = (
	textType: TextType | undefined,
): boolean => {
	const accepted = textStyleKeysOf(textType) as readonly string[];
	return TEXT_EMPHASIS_STYLE_KEYS.some((key) => accepted.includes(key));
};

/**
 * Whether a doc of the type holds its text in a root `text` field: the one body
 * of a root-form doc, or the record of a `"slots"` type's slots.
 *
 * @param textType - The type's `ObjectFeatures.text`; `undefined`, which is a
 *   type holding no text at all, is false
 * @returns True for `"body"`, `"source"`, `"label"`, `"innerLabel"`, `"paragraph"` and `"slots"`, false for `"pathLabel"` (held in a field the type declares itself) and `undefined`
 */
export const hasRootTextField = (textType: TextType | undefined): boolean =>
	isSingleBodyText(textType) || textType === "slots";

/**
 * Whether the type holds its text as a plain string alone, never styled in runs
 * over part of it: a `"source"` body, whose language's own syntax marks its
 * characters out. A run laid over a stretch of it would be dropped on save and
 * never drawn.
 *
 * @param textType - The type's `ObjectFeatures.text`; `undefined`, which is a
 *   type holding no text at all, is false
 * @returns True for `"source"` alone, false for every other text type and `undefined`
 */
export const isPlainText = (textType: TextType | undefined): boolean =>
	textType === "source";
