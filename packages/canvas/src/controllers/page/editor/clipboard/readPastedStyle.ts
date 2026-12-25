import {
	CLIPBOARD_STYLE_ATTRIBUTE,
	CLIPBOARD_VALUE_ATTRIBUTE,
} from "./clipboardAttributes";
import { isFontWeightDrawnBold } from "./isFontWeightDrawnBold";
import {
	RUN_STYLE_ATTRIBUTE,
	RUN_VALUE_ATTRIBUTE,
} from "../../pageDomAttributes";
import type { PageMarkName } from "../PageMarkName";

/** The style of a run as read off elements; its values are not checked. */
export type PastedStyle = Readonly<Partial<Record<PageMarkName, unknown>>>;

const readLink = (element: HTMLElement, style: PastedStyle): PastedStyle =>
	element.localName === "a" && element.hasAttribute("href")
		? { ...style, link: element.getAttribute("href") }
		: style;

/**
 * Reads what an element inside a paragraph a page wrote adds to the style around it, off
 * the clipboard's attributes or those of the page on screen, which the browser copies
 * where the selection reaches beyond the page. Its tag and its CSS say the same less
 * exactly.
 */
export const readOwnStyle = (
	element: HTMLElement,
	style: PastedStyle,
): PastedStyle => {
	const [markName, value] = element.hasAttribute(CLIPBOARD_STYLE_ATTRIBUTE)
		? [CLIPBOARD_STYLE_ATTRIBUTE, CLIPBOARD_VALUE_ATTRIBUTE].map((name) =>
				element.getAttribute(name),
			)
		: [RUN_STYLE_ATTRIBUTE, RUN_VALUE_ATTRIBUTE].map((name) =>
				element.getAttribute(name),
			);
	return markName === null
		? readLink(element, style)
		: {
				...style,
				[markName]: markName === "code" && value === "true" ? true : value,
			};
};

const BOLD_TAG_NAMES: ReadonlySet<string> = new Set(["b", "strong"]);
const ITALIC_TAG_NAMES: ReadonlySet<string> = new Set(["em", "i"]);
const STRUCK_TAG_NAMES: ReadonlySet<string> = new Set(["del", "s", "strike"]);
const CODE_TAG_NAMES: ReadonlySet<string> = new Set([
	"code",
	"kbd",
	"samp",
	"tt",
]);

/**
 * Reads what an element of any other program adds to the style around it: bold, italic,
 * struck through, code and links, of which the CSS wins over the tag, as in the
 * `<b style="font-weight:normal">` Google Docs wraps everything in. Colors, sizes and
 * fonts are left behind.
 */
export const readForeignStyle = (
	element: HTMLElement,
	style: PastedStyle,
): PastedStyle => {
	const { localName: tagName } = element;
	const { fontWeight, fontStyle, textDecorationLine, textDecoration } =
		element.style;
	const isBold =
		fontWeight === "" || fontWeight === "inherit"
			? BOLD_TAG_NAMES.has(tagName) || style.fontWeight !== undefined
			: isFontWeightDrawnBold(fontWeight);
	const isItalic =
		fontStyle === "" || fontStyle === "inherit"
			? ITALIC_TAG_NAMES.has(tagName) || style.fontStyle !== undefined
			: /^(italic|oblique)/.test(fontStyle);
	const decoration = textDecorationLine || textDecoration;
	// Drawn through what is inside as well, whatever that says.
	const isStruck =
		style.textDecoration !== undefined ||
		(decoration === ""
			? STRUCK_TAG_NAMES.has(tagName)
			: decoration.includes("line-through"));
	return readLink(element, {
		fontWeight: isBold ? "bold" : undefined,
		fontStyle: isItalic ? "italic" : undefined,
		textDecoration: isStruck ? "line-through" : undefined,
		code: CODE_TAG_NAMES.has(tagName) ? true : style.code,
		link: style.link,
	});
};
