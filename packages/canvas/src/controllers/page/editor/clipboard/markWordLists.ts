import { WORD_LIST_ATTRIBUTE } from "./clipboardAttributes";

/** Fonts whose digits and letters are drawn as symbols. */
const SYMBOL_FONT = /symbol|wingdings|webdings/i;

/** What a list's number holds or ends in, where a bullet does not. */
const LIST_NUMBER = /\p{Number}|[.)\]．）］、]$/u;

const WORD_LIST_PROPERTY = "mso-list:";

/** The value of `mso-list`, which no browser keeps in `element.style`; null where an element has none. */
const readWordList = (element: Element): string | null =>
	element
		.getAttribute("style")
		?.split(";")
		.map((declaration) => declaration.trim().toLowerCase())
		.find((declaration) => declaration.startsWith(WORD_LIST_PROPERTY))
		?.slice(WORD_LIST_PROPERTY.length)
		.trim() ?? null;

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
 * its own, `mso-list`, and the marker as text.
 *
 * @param body - Any HTML, as parsed; that of other programs stays as it is
 */
export const markWordLists = (body: HTMLElement): void => {
	const markers = Array.from(
		body.querySelectorAll<HTMLElement>('[style*="mso-list" i]'),
	).filter((element) => readWordList(element) === "ignore");
	const numberedParagraphs = new Set<Element>();
	for (const marker of markers) {
		if (!marker.isConnected) {
			// In a marker that is out already.
			continue;
		}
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
	for (const paragraph of Array.from(body.querySelectorAll("p[style]"))) {
		const level = /\blevel(\d+)/.exec(readWordList(paragraph) ?? "")?.[1];
		if (level !== undefined) {
			const kind = numberedParagraphs.has(paragraph) ? "numbered" : "bullet";
			paragraph.setAttribute(
				WORD_LIST_ATTRIBUTE,
				`${kind} ${Number(level) - 1}`,
			);
		}
	}
};
