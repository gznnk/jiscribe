import { BLOCK_TAG_NAMES } from "./blockTagNames";
import { IGNORED_TAG_NAMES } from "./ignoredTagNames";

/**
 * Reads the text of a block of code, its lines apart as they are drawn: by line breaks
 * among the characters, by `<br>`, or each in an element of its own.
 */
export const readCodeText = (codeElement: Element): string => {
	let text = "";
	/** A line ended and nothing on the next yet; of a `<br>`, one before another stays a line. */
	let isLineEnded = false;
	const endLine = (): void => {
		isLineEnded ||= text !== "" && !text.endsWith("\n");
	};
	const breakLine = (): void => {
		if (isLineEnded) {
			text += "\n";
		}
		isLineEnded = true;
	};
	const readElement = (element: Element): void => {
		for (const child of Array.from(element.childNodes)) {
			if (child instanceof Text) {
				if (child.data !== "") {
					text += `${isLineEnded ? "\n" : ""}${child.data}`;
					isLineEnded = false;
				}
			} else if (
				!(child instanceof Element) ||
				IGNORED_TAG_NAMES.has(child.localName)
			) {
				continue;
			} else if (child.localName === "br") {
				breakLine();
			} else {
				const isBlock = BLOCK_TAG_NAMES.has(child.localName);
				if (isBlock) {
					endLine();
				}
				readElement(child);
				if (isBlock) {
					endLine();
				}
			}
		}
	};
	readElement(codeElement);
	return text;
};
