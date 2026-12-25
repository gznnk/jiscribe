import { WORD_LIST_ATTRIBUTE } from "./clipboardAttributes";

/** Fonts whose digits and letters are drawn as symbols. */
const SYMBOL_FONT = /symbol|wingdings|webdings/i;

/** What a list's number holds or ends in, where a bullet does not. */
const LIST_NUMBER = /\p{Number}|[.)\]．）］、]$/u;

const readStyleText = (element: Element): string =>
	element.getAttribute("style") ?? "";

/** Whether an element, or one around it in the paragraph, sets its letters in a font of symbols. */
const isInSymbolFont = (element: HTMLElement, paragraph: Element): boolean => {
	let current: HTMLElement | null = element;
	while (current !== null && current !== paragraph) {
		if (current.style.fontFamily !== "") {
			return SYMBOL_FONT.test(current.style.fontFamily);
		}
		current = current.parentElement;
	}
	return false;
};

/**
 * Tells the list items in Word's HTML by an attribute (WORD_LIST_ATTRIBUTE) and takes
 * their markers out. Word writes an item as a paragraph with the level in a property of
 * its own, `mso-list`, and the marker as text. ProseMirror writes the `style` of every
 * element a `<style>` rule is about anew, without such properties, so this comes before it.
 *
 * @param html - Any HTML; what has no such property comes back as it is
 */
export const markWordLists = (html: string): string => {
	if (!html.includes("mso-list")) {
		return html;
	}
	const wordDocument = new DOMParser().parseFromString(html, "text/html");
	const markers = Array.from(
		wordDocument.querySelectorAll<HTMLElement>('[style*="mso-list" i]'),
	).filter((element) => /mso-list\s*:\s*ignore/i.test(readStyleText(element)));
	const numberedParagraphs = new Set<Element>();
	for (const marker of markers) {
		const paragraph = marker.closest("p");
		if (
			paragraph !== null &&
			!isInSymbolFont(marker, paragraph) &&
			LIST_NUMBER.test(marker.textContent.trim())
		) {
			numberedParagraphs.add(paragraph);
		}
		marker.remove();
	}
	for (const paragraph of Array.from(
		wordDocument.querySelectorAll("p[style]"),
	)) {
		const level = /mso-list\s*:[^;]*\blevel(\d+)/i.exec(
			readStyleText(paragraph),
		)?.[1];
		if (level !== undefined) {
			const kind = numberedParagraphs.has(paragraph) ? "numbered" : "bullet";
			paragraph.setAttribute(
				WORD_LIST_ATTRIBUTE,
				`${kind} ${Number(level) - 1}`,
			);
		}
	}
	return wordDocument.head.innerHTML + wordDocument.body.innerHTML;
};
