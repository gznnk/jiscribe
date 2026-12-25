import type {
	CanvasDoc,
	ObjectDoc,
	PageDoc,
	PARAGRAPH_TEXT_RUN_KEYS,
	ParagraphKind,
} from "@jiscribe/doc";
import {
	DEFAULT_PARAGRAPH_KIND,
	findTextRunStyleProblem,
	isAutoColor,
	isParagraphKind,
	isTextLinkUrl,
	MAX_LIST_LEVEL,
	PARAGRAPH_LOOKS,
} from "@jiscribe/doc";
import { Schema } from "prosemirror-model";
import type { Attrs, MarkSpec, NodeSpec } from "prosemirror-model";

import { isCssColor } from "../../../foundation/color/isCssColor";
import { applyTextRunCss } from "../../../rendering/objects/utils/applyTextRunCss";
import {
	resolveTextRunCss,
	TEXT_LINK_CSS,
	TEXT_LINK_TARGET_ATTRIBUTES,
} from "../../../rendering/objects/utils/resolveTextRunCss";
import {
	LIST_LEVEL_ATTRIBUTE,
	PARAGRAPH_KIND_ATTRIBUTE,
	UNKNOWN_TYPE_ATTRIBUTE,
} from "../pageDomAttributes";

/** The kinds a `paragraph` node may have: a block of code is a node of its own. */
type TextParagraphKind = Exclude<ParagraphKind, "code">;

/** The element each kind of paragraph is, so that a page reads as one without its looks. */
const PARAGRAPH_TAG_NAMES: Record<TextParagraphKind, string> = {
	title: "h1",
	heading1: "h2",
	heading2: "h3",
	heading3: "h4",
	body: "p",
	bullet: "p",
	numbered: "p",
	quote: "p",
};

/**
 * Reads a paragraph's fields off its element. ProseMirror reads the page on screen back
 * through this, and an element there need not be one the page drew, so a field holding
 * anything else reads as its default, a level out of range as the nearest one.
 */
const readParagraphAttrs = (element: HTMLElement): Attrs => {
	const kind = element.getAttribute(PARAGRAPH_KIND_ATTRIBUTE);
	const listLevel = Number(element.getAttribute(LIST_LEVEL_ATTRIBUTE));
	return {
		kind:
			isParagraphKind(kind) && kind !== "code" ? kind : DEFAULT_PARAGRAPH_KIND,
		listLevel: Number.isInteger(listLevel)
			? Math.min(Math.max(listLevel, 0), MAX_LIST_LEVEL)
			: 0,
	};
};

/** The attributes of `doc`: what a page document says beside its blocks. */
export type FileAttrs = {
	headingNumbers: boolean;
	pageId: PageDoc["id"] | null;
	pageMeta: PageDoc["meta"] | null;
	fileMeta: CanvasDoc["meta"] | null;
	background: string | null;
	view: CanvasDoc["view"] | null;
};

const nodes = {
	doc: {
		content: "block+",
		// What the page and its file say beside the blocks, each null where the file says
		// nothing (FileAttrs).
		attrs: {
			headingNumbers: { default: false },
			pageId: { default: null },
			pageMeta: { default: null },
			fileMeta: { default: null },
			background: { default: null },
			view: { default: null },
		},
	},
	paragraph: {
		group: "block",
		content: "inline*",
		// A click with Ctrl or Cmd held would select it whole.
		selectable: false,
		attrs: {
			// Null on no paragraph the document has: ProseMirror wants a block it could
			// make itself, all of whose attributes have a default.
			id: { default: null },
			kind: { default: DEFAULT_PARAGRAPH_KIND },
			listLevel: { default: 0 },
			meta: { default: null },
		},
		toDOM: ({ attrs }) => {
			const kind = attrs.kind as TextParagraphKind;
			return [
				PARAGRAPH_TAG_NAMES[kind],
				{
					[PARAGRAPH_KIND_ATTRIBUTE]: kind,
					// Another kind may hold a level too, which nothing reads.
					[LIST_LEVEL_ATTRIBUTE]:
						PARAGRAPH_LOOKS[kind].indentPerLevel > 0 ? attrs.listLevel : null,
				},
				0,
			];
		},
		parseDOM: [...new Set(Object.values(PARAGRAPH_TAG_NAMES))].map((tag) => ({
			tag,
			getAttrs: readParagraphAttrs,
		})),
	},
	codeBlock: {
		group: "block",
		content: "text*",
		marks: "",
		code: true,
		selectable: false,
		attrs: { id: { default: null }, meta: { default: null } },
		toDOM: () => [
			"pre",
			{ [PARAGRAPH_KIND_ATTRIBUTE]: "code" satisfies ParagraphKind },
			0,
		],
		parseDOM: [{ tag: "pre", preserveWhitespace: "full" }],
	},
	// An object of a type the page does not know, held whole. Nothing reads one back off
	// an element: what is inside could not be checked.
	unknownBlock: {
		group: "block",
		atom: true,
		attrs: { object: {} },
		toDOM: ({ attrs }) => [
			"div",
			{ [UNKNOWN_TYPE_ATTRIBUTE]: (attrs.object as ObjectDoc).type },
		],
	},
	text: { group: "inline" },
	/** A "\n" in the text of a paragraph; a block of code holds its own as characters. */
	hardBreak: {
		group: "inline",
		inline: true,
		selectable: false,
		// What joining code onto a paragraph turns its "\n" into, and the other way round.
		linebreakReplacement: true,
		leafText: () => "\n",
		toDOM: () => ["br"],
		parseDOM: [{ tag: "br" }],
	},
} satisfies Record<string, NodeSpec>;

/** The fields a run may be styled by here (PARAGRAPH_TEXT_RUN_KEYS), each a mark of its own. */
export type PageMarkName = Exclude<
	(typeof PARAGRAPH_TEXT_RUN_KEYS)[number],
	"text"
>;

/** Which mark a run's `<span>` stands for, and the value it was drawn with. */
const MARK_NAME_ATTRIBUTE = "data-run-style";
const MARK_VALUE_ATTRIBUTE = "data-run-value";

/** The marks whose value has to be a color to the browser as well as to the parser. */
const COLOR_MARK_NAMES: ReadonlySet<PageMarkName> = new Set<PageMarkName>([
	"fontColor",
	"highlight",
]);

/** Whether a value read off an element may be written to a file as the mark's. */
const isMarkValue = (markName: PageMarkName, value: unknown): boolean =>
	// To findTextRunStyleProblem a null is a mark taken off, which is no problem.
	value !== null &&
	findTextRunStyleProblem({ [markName]: value }) === null &&
	(!COLOR_MARK_NAMES.has(markName) || isAutoColor(value) || isCssColor(value));

type StyleMarkOptions = {
	/** Gives the value an attribute stands for, to be checked; the attribute itself when omitted. */
	readValue?: (attributeValue: string | null) => unknown;
	/** Written over the CSS a run with the field alone is drawn with. */
	css?: Parameters<typeof applyTextRunCss>[1];
};

/** The spec of a mark that draws its characters as a run with that one field is drawn on a canvas. */
const createStyleMarkSpec = (
	markName: PageMarkName,
	{ readValue = (value) => value, css }: StyleMarkOptions = {},
): MarkSpec => ({
	attrs: { value: {} },
	toDOM: ({ attrs }) => {
		const span = document.createElement("span");
		span.setAttribute(MARK_NAME_ATTRIBUTE, markName);
		span.setAttribute(MARK_VALUE_ATTRIBUTE, String(attrs.value));
		applyTextRunCss(span, {
			...resolveTextRunCss({ [markName]: attrs.value }),
			...css,
		});
		return { dom: span, contentDOM: span };
	},
	parseDOM: [
		{
			tag: `span[${MARK_NAME_ATTRIBUTE}="${markName}"]`,
			getAttrs: (element) => {
				const value = readValue(element.getAttribute(MARK_VALUE_ATTRIBUTE));
				return isMarkValue(markName, value) ? { value } : false;
			},
		},
	],
});

/**
 * The marks, each inside those before it. A link is the innermost, its underline over
 * whatever line the run draws, as on a canvas (RichTextContent).
 */
const marks = {
	fontColor: createStyleMarkSpec("fontColor"),
	fontWeight: createStyleMarkSpec("fontWeight"),
	fontStyle: createStyleMarkSpec("fontStyle"),
	textDecoration: createStyleMarkSpec("textDecoration"),
	code: createStyleMarkSpec("code", { readValue: (value) => value === "true" }),
	// Right inside the code it may be on, whose ground it takes the place of, rounded alike.
	highlight: createStyleMarkSpec("highlight", {
		css: { borderRadius: "inherit", boxDecorationBreak: "inherit" },
	}),
	link: {
		attrs: { value: {} },
		inclusive: false,
		toDOM: ({ attrs }) => {
			const url = attrs.value as string;
			// One that may not be opened is drawn as text alone, as on a canvas.
			if (!isTextLinkUrl(url)) {
				return ["span", 0];
			}
			const anchor = document.createElement("a");
			anchor.href = url;
			anchor.target = TEXT_LINK_TARGET_ATTRIBUTES.target;
			anchor.rel = TEXT_LINK_TARGET_ATTRIBUTES.rel;
			// A drag started on it selects text, as anywhere else on the page.
			anchor.draggable = false;
			applyTextRunCss(anchor, TEXT_LINK_CSS);
			return { dom: anchor, contentDOM: anchor };
		},
		parseDOM: [
			{
				tag: "a[href]",
				getAttrs: (element) => {
					const value = element.getAttribute("href");
					return isMarkValue("link", value) ? { value } : false;
				},
			},
		],
	},
} satisfies Record<PageMarkName, MarkSpec>;

/**
 * What a page is while it is on screen: its blocks, the text in them and the marks its
 * runs carry. What the page and its file say beside those are attributes of `doc`, so that
 * a change of one is a change of the document like any other, undone like any other.
 *
 * The rules reading an element back check every value they take: they are how whatever a
 * browser leaves in the page would get into the file, where the parser refuses it.
 */
export const pageSchema = new Schema({ nodes, marks });
