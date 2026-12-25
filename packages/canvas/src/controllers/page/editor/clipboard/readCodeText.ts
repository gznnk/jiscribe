import { BLOCK_TAG_NAMES } from "./blockTagNames";
import { isUndrawnElement } from "./isUndrawnElement";

/**
 * Reads the text of a block of code, its lines apart as they are drawn: by line breaks
 * among the characters, by `<br>`, or each in an element of its own.
 */
export const readCodeText = (codeElement: Element): string => {
	let text = "";
	/** A line ended and nothing on the next yet; of a `<br>`, one before another stays a line. */
	let isLineEnded = false;
	/** Whether nothing stands on the last line of the text. Not read off it, which would be to go through all of it again for each line. */
	let isLineEmpty = true;
	const endLine = (): void => {
		isLineEnded ||= !isLineEmpty;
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
					isLineEmpty = child.data.endsWith("\n");
				}
			} else if (
				!(child instanceof Element) ||
				isUndrawnElement(child as HTMLElement)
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
