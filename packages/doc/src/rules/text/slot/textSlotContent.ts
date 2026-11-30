import type { RichText } from "../../../model/objects/types/text/RichText";
import { isTextRows } from "../../../model/objects/types/text/TextSlot";
import type { TextSlotContent } from "../../../model/objects/types/text/TextSlot";
import {
	joinRichTextLines,
	normalizeRichText,
	richTextToPlain,
	splitRichTextLines,
} from "../rich/richText";

/**
 * A slot's content as the single body of text it draws as: rows joined with
 * "\n", one body as it is. What an edit of the slot starts from, and what
 * {@link writeTextSlotContent} takes back.
 *
 * @param content - Either content kind; empty rows (`[]`) read as `""`
 * @returns The joined rows in canonical form, or the body itself (not
 *   normalized, and the same reference)
 */
export const readTextSlotContent = (content: TextSlotContent): RichText =>
	isTextRows(content) ? joinRichTextLines(content) : content;

/**
 * One body of text as a slot stores it, in the content kind the slot already
 * holds: split at its newlines into rows when `previous` is rows, one body
 * otherwise. The inverse of {@link readTextSlotContent}.
 *
 * @param previous - The content being replaced; only its kind is read, never
 *   its characters or styling (carrying those over is remapRichText's job)
 * @param body - The new text, runs included; stored in canonical form. The
 *   newlines between rows are split points, so their own styling is dropped
 * @returns Rows, one per line and `[]` (not `[""]`) for an empty body; or the
 *   canonical body, `""` for an empty one
 */
export const writeTextSlotContent = (
	previous: TextSlotContent,
	body: RichText,
): TextSlotContent => {
	const canonicalBody = normalizeRichText(body);
	if (!isTextRows(previous)) {
		return canonicalBody;
	}
	return richTextToPlain(canonicalBody) === ""
		? []
		: splitRichTextLines(canonicalBody);
};
