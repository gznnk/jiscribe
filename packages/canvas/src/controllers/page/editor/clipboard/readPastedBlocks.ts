import type { ParagraphKind } from "@jiscribe/doc";
import {
	DEFAULT_PARAGRAPH_KIND,
	isListParagraphKind,
	isParagraphKind,
	PARAGRAPH_LOOKS,
} from "@jiscribe/doc";
import type { Node as PageNode } from "prosemirror-model";

import { BLOCK_TAG_NAMES } from "./blockTagNames";
import {
	CLIPBOARD_ID_ATTRIBUTE,
	CLIPBOARD_KIND_ATTRIBUTE,
	WORD_LIST_ATTRIBUTE,
} from "./clipboardAttributes";
import { IGNORED_TAG_NAMES } from "./ignoredTagNames";
import { readCodeText } from "./readCodeText";
import type { PastedStyle } from "./readPastedStyle";
import { readForeignStyle, readOwnStyle } from "./readPastedStyle";
import {
	LIST_LEVEL_ATTRIBUTE,
	PARAGRAPH_KIND_ATTRIBUTE,
} from "../../pageDomAttributes";
import { createRunMarks } from "../createRunMarks";
import { pageSchema } from "../pageSchema";

/** What the elements around a text make of it. */
type TextContext = {
	kind: ParagraphKind;
	listLevel: unknown;
	/** The kind of the list around it, and how many lists that one is in; -1 outside of any. */
	listKind: ParagraphKind;
	listDepth: number;
	/** The list item it is in, whose paragraphs are lines of one; null outside of any. */
	item: object | null;
	/** Whether a page wrote it: every character counts, and the style is told by attributes. */
	isOwn: boolean;
	/** Whether its white space is drawn as it is written. */
	isSpaceKept: boolean;
	style: PastedStyle;
};

type OpenParagraph = Pick<
	TextContext,
	"kind" | "listLevel" | "item" | "isOwn"
> & {
	id: string | null;
	runs: { text: string; style: PastedStyle }[];
	/** The line breaks before the next text; those no text follows are not drawn. */
	breakCount: number;
	/** Whether the last character is a space that is not drawn at the end of a line. */
	hasLooseSpace: boolean;
};

const HEADING_KINDS: Partial<Record<string, ParagraphKind>> = {
	h1: "heading1",
	h2: "heading2",
	h3: "heading3",
	h4: "heading3",
	h5: "heading3",
	h6: "heading3",
};

const LIST_KINDS: Partial<Record<string, ParagraphKind>> = {
	ul: "bullet",
	ol: "numbered",
};

const MONOSPACED_FONT = /mono|consolas|menlo|monaco|courier/i;

/** Whether an element is a block of code: a `<pre>`, or the `<div>` a code editor sets its lines in. */
const isCodeElement = (element: HTMLElement): boolean =>
	element.localName === "pre" ||
	(element.localName === "div" &&
		MONOSPACED_FONT.test(element.style.fontFamily) &&
		element.querySelector(":not(div, span, br)") === null);

/** The kind a page wrote on an element; null on any other element. */
const readOwnKind = (element: HTMLElement): ParagraphKind | null => {
	const kind =
		element.getAttribute(CLIPBOARD_KIND_ATTRIBUTE) ??
		element.getAttribute(PARAGRAPH_KIND_ATTRIBUTE);
	return isParagraphKind(kind) ? kind : null;
};

/** Whether the CSS of an element has its white space drawn as written; null where it says nothing. */
const readIsSpaceKept = ({ style }: HTMLElement): boolean | null => {
	const whiteSpace =
		style.whiteSpace || style.getPropertyValue("white-space-collapse");
	return whiteSpace === "" || whiteSpace === "inherit"
		? null
		: /^(pre|break-spaces)/.test(whiteSpace) && whiteSpace !== "pre-line";
};

/** What a block other than a page's own makes of the text in it. */
const readBlockContext = (
	element: HTMLElement,
	context: TextContext,
): TextContext => {
	const { localName: tagName } = element;
	const listKind = LIST_KINDS[tagName];
	if (listKind !== undefined) {
		return {
			...context,
			listKind,
			listDepth: context.listDepth + 1,
			item: null,
		};
	}
	if (tagName === "li") {
		return {
			...context,
			kind: context.listKind,
			listLevel: context.listDepth,
			item: element,
		};
	}
	const [wordKind, wordLevel] = (
		element.getAttribute(WORD_LIST_ATTRIBUTE) ?? ""
	).split(" ");
	if (isParagraphKind(wordKind) && isListParagraphKind(wordKind)) {
		return { ...context, kind: wordKind, listLevel: wordLevel };
	}
	const kind =
		tagName === "blockquote" ? "quote" : (HEADING_KINDS[tagName] ?? null);
	return kind === null || context.item !== null
		? context
		: { ...context, kind };
};

/** What CSS collapses into one space, the no-break space not among it. */
const WHITE_SPACE = /[ \t\r\n\f]+/g;

/**
 * Reads the HTML of a clipboard as a row of paragraphs and blocks of code, whatever
 * elements they are in: headings, lists, quotes, code, bold, italic and struck-through
 * text, inline code and links, and in what a page wrote everything it wrote. A cell of a
 * table is a paragraph. Paragraphs with nothing but white space are left out, but for a
 * page's own.
 *
 * Nothing read is checked, attributes included: that is cleanPastedSlice's.
 *
 * @param container - What holds the elements, in a document that is not shown
 */
export const readPastedBlocks = (container: Node): PageNode[] => {
	const blocks: PageNode[] = [];
	let open: OpenParagraph | null = null;

	const openParagraph = (
		{ kind, listLevel, item }: TextContext,
		ownId?: string | null,
	): OpenParagraph => ({
		kind,
		listLevel,
		item,
		isOwn: ownId !== undefined,
		id: ownId ?? null,
		runs: [],
		breakCount: 0,
		hasLooseSpace: false,
	});

	const dropLooseSpace = (paragraph: OpenParagraph): void => {
		const { runs } = paragraph;
		if (paragraph.hasLooseSpace) {
			const lastRun = runs.pop()!;
			if (lastRun.text.length > 1) {
				runs.push({ ...lastRun, text: lastRun.text.slice(0, -1) });
			}
			paragraph.hasLooseSpace = false;
		}
	};

	const closeParagraph = (): void => {
		if (open === null) {
			return;
		}
		dropLooseSpace(open);
		const { id, kind, listLevel, runs, isOwn } = open;
		open = null;
		if (!isOwn && runs.every(({ text }) => text.trim() === "")) {
			return;
		}
		// A page draws a heading bold without a word of it.
		const isBoldImplied = !isOwn && PARAGRAPH_LOOKS[kind].isBold;
		blocks.push(
			pageSchema.nodes.paragraph.create(
				{ id, kind, listLevel },
				runs.map(({ text, style }) =>
					pageSchema.text(
						text,
						createRunMarks(
							isBoldImplied ? { ...style, fontWeight: undefined } : style,
						),
					),
				),
			),
		);
	};

	const addCode = (text: string, id: string | null): void => {
		blocks.push(
			pageSchema.nodes.codeBlock.create(
				{ id },
				text === "" ? null : pageSchema.text(text),
			),
		);
	};

	const addText = (data: string, context: TextContext): void => {
		if (open?.isOwn === true) {
			if (data !== "") {
				open.runs.push({ text: data, style: context.style });
			}
			return;
		}
		const { isSpaceKept, style } = context;
		let text = isSpaceKept ? data : data.replace(WHITE_SPACE, " ");
		const isAtLineStart =
			open === null || open.runs.length === 0 || open.breakCount > 0;
		if (!isSpaceKept && (isAtLineStart || open!.hasLooseSpace)) {
			text = text.replace(/^ /, "");
		}
		if (text === "") {
			return;
		}
		open ??= openParagraph(context);
		if (open.runs.length > 0 && open.breakCount > 0) {
			open.runs.push({ text: "\n".repeat(open.breakCount), style });
		}
		open.breakCount = 0;
		open.runs.push({ text, style });
		open.hasLooseSpace = !isSpaceKept && text.endsWith(" ");
	};

	const addLineBreak = (element: HTMLElement, { style }: TextContext): void => {
		if (open === null) {
			return;
		}
		if (!open.isOwn) {
			dropLooseSpace(open);
			open.breakCount++;
		} else if (!element.classList.contains("ProseMirror-trailingBreak")) {
			open.runs.push({ text: "\n", style });
		}
	};

	/** Ends the text before a block or after it: a line within the same list item, else a paragraph. */
	const endText = ({ item }: TextContext): void => {
		if (open === null || open.isOwn || item === null || open.item !== item) {
			closeParagraph();
			return;
		}
		dropLooseSpace(open);
		open.breakCount = Math.max(open.breakCount, 1);
	};

	const readOwnParagraph = (
		element: HTMLElement,
		kind: ParagraphKind,
		context: TextContext,
	): void => {
		closeParagraph();
		const id = element.getAttribute(CLIPBOARD_ID_ATTRIBUTE);
		if (kind === "code") {
			addCode(readCodeText(element), id);
			return;
		}
		const ownContext: TextContext = {
			...context,
			kind,
			listLevel:
				element.getAttribute(LIST_LEVEL_ATTRIBUTE) ?? context.listDepth,
			item: null,
			isOwn: true,
			style: {},
		};
		open = openParagraph(ownContext, id);
		readChildren(element, ownContext);
		closeParagraph();
	};

	const readElement = (element: HTMLElement, context: TextContext): void => {
		const { localName: tagName } = element;
		if (IGNORED_TAG_NAMES.has(tagName) || element.style.display === "none") {
			return;
		}
		if (tagName === "br") {
			addLineBreak(element, context);
			return;
		}
		const ownKind = readOwnKind(element);
		if (ownKind !== null) {
			readOwnParagraph(element, ownKind, context);
			return;
		}
		if (isCodeElement(element)) {
			closeParagraph();
			// VSCode writes the indentation in no-break spaces on Windows.
			const code = readCodeText(element).replaceAll("\u00a0", " ");
			if (code.trim() !== "") {
				addCode(code.replace(/\n$/, ""), null);
			}
			return;
		}
		const styledContext: TextContext = context.isOwn
			? { ...context, style: readOwnStyle(element, context.style) }
			: {
					...context,
					style: readForeignStyle(element, context.style),
					isSpaceKept: readIsSpaceKept(element) ?? context.isSpaceKept,
				};
		if (!BLOCK_TAG_NAMES.has(tagName)) {
			readChildren(element, styledContext);
			return;
		}
		const blockContext = readBlockContext(element, styledContext);
		endText(blockContext);
		readChildren(element, blockContext);
		endText(blockContext);
	};

	const readChildren = (parent: Node, context: TextContext): void => {
		// WebKit's stand-in for the spaces between words.
		const isSpaceReplaced =
			parent instanceof Element &&
			parent.classList.contains("Apple-converted-space");
		for (const child of Array.from(parent.childNodes)) {
			if (child instanceof Text) {
				addText(
					isSpaceReplaced ? child.data.replaceAll("\u00a0", " ") : child.data,
					isSpaceReplaced ? { ...context, isSpaceKept: true } : context,
				);
			} else if (child instanceof Element) {
				readElement(child as HTMLElement, context);
			}
		}
	};

	readChildren(container, {
		kind: DEFAULT_PARAGRAPH_KIND,
		listLevel: 0,
		listKind: "bullet",
		listDepth: -1,
		item: null,
		isOwn: false,
		isSpaceKept: false,
		style: {},
	});
	closeParagraph();
	return blocks;
};
