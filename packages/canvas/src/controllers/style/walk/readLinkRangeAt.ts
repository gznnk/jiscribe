import { isString } from "@jiscribe/basic-validators";
import type { RichText } from "@jiscribe/doc";

/**
 * The link a caret stands in: the one of the character before it, or else of the
 * one after it, so a caret at either end of a link still means that link.
 *
 * @param rich - The body the caret is in
 * @param offset - The caret, in UTF-16 code units
 * @returns The offsets of every adjacent run linking to the same URL, whatever else each is styled with (a link partly in bold is one link); null when neither neighboring character is linked
 */
export const readLinkRangeAt = (
	rich: RichText,
	offset: number,
): { start: number; end: number } | null => {
	if (isString(rich)) {
		return null;
	}
	const linkRanges: { url: string; start: number; end: number }[] = [];
	let runStart = 0;
	for (const { text, link } of rich) {
		const runEnd = runStart + text.length;
		const previous = linkRanges.at(-1);
		if (previous?.end === runStart && previous.url === link) {
			previous.end = runEnd;
		} else if (link !== undefined) {
			linkRanges.push({ url: link, start: runStart, end: runEnd });
		}
		runStart = runEnd;
	}
	const linkRange =
		linkRanges.find(({ start, end }) => start < offset && offset <= end) ??
		linkRanges.find(({ start }) => start === offset);
	return linkRange === undefined
		? null
		: { start: linkRange.start, end: linkRange.end };
};
