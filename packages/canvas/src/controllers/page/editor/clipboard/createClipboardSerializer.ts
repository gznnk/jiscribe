import type { ParagraphKind } from "@jiscribe/doc";
import { isAutoColor, isTextLinkUrl } from "@jiscribe/doc";
import type { DOMOutputSpec, Fragment, Mark, Node } from "prosemirror-model";
import { DOMSerializer } from "prosemirror-model";

import {
	CLIPBOARD_ID_ATTRIBUTE,
	CLIPBOARD_KIND_ATTRIBUTE,
	CLIPBOARD_STYLE_ATTRIBUTE,
	CLIPBOARD_VALUE_ATTRIBUTE,
} from "./clipboardAttributes";
import { isFontWeightDrawnBold } from "./isFontWeightDrawnBold";
import { applyTextRunCss } from "../../../../rendering/objects/utils/applyTextRunCss";
import type { TextRunCss } from "../../../../rendering/objects/utils/resolveTextRunCss";
import { hasTextDecorationToken } from "../../../style/entries/utils/textDecorationToken";
import type { PageMarkName } from "../PageMarkName";
import { pageSchema } from "../pageSchema";
import { readBlockKind } from "../readBlockKind";

/** The tag of each kind, by what other programs take it for; not the ones on screen. */
const CLIPBOARD_TAG_NAMES: Record<ParagraphKind, string> = {
	title: "h1",
	heading1: "h1",
	heading2: "h2",
	heading3: "h3",
	body: "p",
	bullet: "li",
	numbered: "li",
	quote: "p",
	code: "pre",
};

const LIST_TAG_NAMES: Partial<Record<ParagraphKind, string>> = {
	bullet: "ul",
	numbered: "ol",
};

/** The tag that says a field of the style in plain HTML, and the CSS where the tag does not say it all. */
const CLIPBOARD_MARK_LOOKS: Record<
	Exclude<PageMarkName, "link">,
	(value: string) => { tagName: string; css?: TextRunCss }
> = {
	fontWeight: (fontWeight) =>
		isFontWeightDrawnBold(fontWeight)
			? { tagName: "strong" }
			: { tagName: "span", css: { fontWeight } },
	fontStyle: (fontStyle) =>
		fontStyle === "italic"
			? { tagName: "em" }
			: { tagName: "span", css: { fontStyle } },
	textDecoration: (textDecoration) =>
		hasTextDecorationToken(textDecoration, "line-through")
			? { tagName: "s" }
			: { tagName: "span", css: { textDecoration } },
	code: () => ({ tagName: "code" }),
	highlight: (backgroundColor) => ({
		tagName: "mark",
		css: { backgroundColor },
	}),
	fontColor: (color) => ({
		tagName: "span",
		// What "auto" is drawn in is this theme's, and no other program's.
		css: isAutoColor(color) ? {} : { color },
	}),
};

const drawMark = ({ type, attrs }: Mark): DOMOutputSpec => {
	const markName = type.name as PageMarkName;
	if (markName === "link") {
		return isTextLinkUrl(attrs.value)
			? ["a", { href: attrs.value }, 0]
			: ["span", 0];
	}
	const { tagName, css = {} } = CLIPBOARD_MARK_LOOKS[markName](attrs.value);
	const element = document.createElement(tagName);
	element.setAttribute(CLIPBOARD_STYLE_ATTRIBUTE, markName);
	element.setAttribute(CLIPBOARD_VALUE_ATTRIBUTE, String(attrs.value));
	applyTextRunCss(element, css);
	return { dom: element, contentDOM: element };
};

const drawBlock = (block: Node): DOMOutputSpec => {
	const kind = readBlockKind(block)!;
	const attributes = {
		[CLIPBOARD_KIND_ATTRIBUTE]: kind,
		[CLIPBOARD_ID_ATTRIBUTE]: block.attrs.id,
	};
	return kind === "code"
		? ["pre", attributes, ["code", 0]]
		: [CLIPBOARD_TAG_NAMES[kind], attributes, 0];
};

/** Draws one block and what is in it; the lists and quotes around it are the one below's. */
const blockSerializer = new DOMSerializer(
	{
		paragraph: drawBlock,
		codeBlock: drawBlock,
		hardBreak: () => ["br"],
	},
	Object.fromEntries(
		Object.keys(pageSchema.marks).map((markName) => [markName, drawMark]),
	),
);

class ClipboardSerializer extends DOMSerializer {
	constructor() {
		super({}, {});
	}

	serializeFragment(
		blocks: Fragment,
		options: { document?: Document } = {},
		target?: HTMLElement | DocumentFragment,
	): HTMLElement | DocumentFragment {
		const clipboardDocument = options.document ?? document;
		const container = target ?? clipboardDocument.createDocumentFragment();
		/** The lists the last item is in, outermost first; none behind another block. */
		let openLists: HTMLElement[] = [];
		let openQuote: HTMLElement | null = null;
		blocks.forEach((block) => {
			if (block.type === pageSchema.nodes.unknownBlock) {
				openLists = [];
				openQuote = null;
				return;
			}
			const kind = readBlockKind(block)!;
			const element = blockSerializer.serializeNode(block, options);
			const listTagName = LIST_TAG_NAMES[kind];
			if (listTagName !== undefined) {
				openQuote = null;
				const level = block.attrs.listLevel as number;
				openLists = openLists.slice(0, level + 1);
				if (openLists[level]?.localName !== listTagName) {
					openLists = openLists.slice(0, level);
				}
				while (openLists.length <= level) {
					const list = clipboardDocument.createElement(listTagName);
					const outerList = openLists.at(-1);
					const itemAbove = outerList?.lastElementChild;
					// Right in the outer list where a level is passed over.
					(itemAbove?.localName === "li"
						? itemAbove
						: (outerList ?? container)
					).append(list);
					openLists.push(list);
				}
				openLists[level].append(element);
				return;
			}
			openLists = [];
			if (kind !== "quote") {
				openQuote = null;
				container.append(element);
				return;
			}
			if (openQuote === null) {
				openQuote = clipboardDocument.createElement("blockquote");
				container.append(openQuote);
			}
			openQuote.append(element);
		});
		return container;
	}
}

/**
 * Makes what writes a page's blocks to the clipboard as the plain tags other programs
 * read, with what only a page understands in attributes. Marks and numbers are left to
 * the lists; blocks of an unknown type are left out, what is in them being nothing a paste
 * could check.
 */
export const createClipboardSerializer = (): DOMSerializer =>
	new ClipboardSerializer();
