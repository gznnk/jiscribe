import type { ParagraphKind } from "@jiscribe/doc";
import { isAutoColor, PARAGRAPH_LOOKS } from "@jiscribe/doc";
import type { Mark } from "prosemirror-model";
import type { EditorState } from "prosemirror-state";
import { TextSelection } from "prosemirror-state";

import type { PageMarkName } from "./PageMarkName";
import { pageSchema } from "./pageSchema";
import { readBlockKind } from "./readBlockKind";
import {
	hasTextDecorationToken,
	setTextDecorationToken,
} from "../../style/entries/utils/textDecorationToken";
import type { SelectionValue } from "../../style/SelectionValue";
import { combineSelectionValues } from "../../style/SelectionValue";
import type {
	CoreStyleIntentKind,
	StyleIntent,
	StyleIntentValueType,
} from "../../style/StyleIntent";
import { styleIntentValue } from "../../style/StyleIntent";

/** The style intents the text of a page takes; `strikethrough` is one line of `textDecoration`. */
type PageStyleKind = Extract<
	CoreStyleIntentKind,
	Exclude<PageMarkName, "textDecoration"> | "strikethrough"
>;

/** What a stretch of text says about each style, the way a canvas's menus are told it. */
export type PageTextStyles = {
	readonly [Kind in PageStyleKind]: SelectionValue<StyleIntentValueType<Kind>>;
};

/** Letters all drawn alike: their marks, and the kind of the paragraph they are in. */
export type StyledLetters = { marks: readonly Mark[]; kind: ParagraphKind };

const readMarkValue = (marks: readonly Mark[], markName: PageMarkName) =>
	pageSchema.marks[markName].isInSet(marks)?.attrs.value;

/** The weight of a kind's letters whose runs say none. */
const readKindFontWeight = (kind: ParagraphKind): string =>
	PARAGRAPH_LOOKS[kind].isBold ? "bold" : "normal";

/** What letters are drawn with, whether a mark says it or nothing does. */
const STYLE_READERS: {
	[Kind in PageStyleKind]: (
		letters: StyledLetters,
	) => StyleIntentValueType<Kind>;
} = {
	fontWeight: ({ marks, kind }) =>
		readMarkValue(marks, "fontWeight") ?? readKindFontWeight(kind),
	fontStyle: ({ marks }) => readMarkValue(marks, "fontStyle") ?? "normal",
	strikethrough: ({ marks }) =>
		hasTextDecorationToken(
			readMarkValue(marks, "textDecoration"),
			"line-through",
		),
	code: ({ marks }) => readMarkValue(marks, "code") === true,
	highlight: ({ marks }) => readMarkValue(marks, "highlight"),
	link: ({ marks }) => readMarkValue(marks, "link"),
	fontColor: ({ marks }) => {
		const color = readMarkValue(marks, "fontColor");
		return isAutoColor(color) ? undefined : color;
	},
};

/** The selected letters, those of code left out, which no style is put on; none for a caret. */
export const readSelectedLetters = ({
	doc,
	selection: { from, to, empty },
}: EditorState): StyledLetters[] => {
	const letters: StyledLetters[] = [];
	if (!empty) {
		doc.nodesBetween(from, to, (node, _position, parent) => {
			if (node.isText) {
				letters.push({ marks: node.marks, kind: parent!.attrs.kind });
			}
			return node.type === pageSchema.nodes.paragraph;
		});
	}
	return letters;
};

/** How the next letter typed at the caret is drawn; null where it is in code or there is no caret. */
export const readNextLetter = ({
	selection,
	storedMarks,
}: EditorState): StyledLetters | null => {
	const { $from, empty } = selection;
	if (!(selection instanceof TextSelection) || !empty) {
		return null;
	}
	const kind = readBlockKind($from.parent)!;
	return kind === "code" ? null : { marks: storedMarks ?? $from.marks(), kind };
};

/** Reads what letters say about each style: `none` throughout where there are none. */
export const readTextStyles = (
	letters: readonly StyledLetters[],
): PageTextStyles =>
	Object.fromEntries(
		Object.entries(STYLE_READERS).map(([styleKind, readStyle]) => [
			styleKind,
			combineSelectionValues(
				letters.map((letter): unknown => readStyle(letter)),
			),
		]),
	) as PageTextStyles;

/** The values that say a style is off, for which nothing is written. */
const OFF_VALUES: ReadonlySet<unknown> = new Set([
	"normal",
	"none",
	"",
	false,
	undefined,
]);

/** Whether a page's text takes the style. */
export const isPageStyleIntent = ({ kind }: StyleIntent): boolean =>
	Object.hasOwn(STYLE_READERS, kind);

/**
 * Whether a value is to be written on letters, or the mark taken off: nothing says what
 * they have without it, and only in a bold kind is "normal" something to say.
 */
const isValueWritten = (
	markName: PageMarkName,
	value: unknown,
	kind: ParagraphKind,
): boolean =>
	markName === "fontWeight" && PARAGRAPH_LOOKS[kind].isBold
		? value === "normal" || (!OFF_VALUES.has(value) && value !== "bold")
		: !OFF_VALUES.has(value);

/**
 * Gives letters a style.
 *
 * @param intent - One isPageStyleIntent is true for
 * @returns The marks they carry then
 */
export const changeStyleMarks = (
	{ marks, kind }: StyledLetters,
	intent: StyleIntent,
): readonly Mark[] => {
	const styleKind = intent.kind as PageStyleKind;
	const markName = styleKind === "strikethrough" ? "textDecoration" : styleKind;
	const value =
		styleKind === "strikethrough"
			? setTextDecorationToken(
					readMarkValue(marks, "textDecoration"),
					"line-through",
					styleIntentValue(intent) === true,
				)
			: styleIntentValue(intent);
	const markType = pageSchema.marks[markName];
	return isValueWritten(markName, value, kind)
		? markType.create({ value }).addToSet(marks)
		: markType.removeFromSet(marks);
};
