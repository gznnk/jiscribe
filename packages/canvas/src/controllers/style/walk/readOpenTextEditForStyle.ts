import type { RichText } from "@jiscribe/doc";
import { isPlainText, isSameRichText } from "@jiscribe/doc";

import type { ObjectState } from "../../../states/objects/base/ObjectState";
import {
	readRichTextSlot,
	writeRichTextSlot,
} from "../../../states/objects/types/TextSlots";
import type { CanvasControllerState } from "../../CanvasTypes";
import { readOpenTextEdit } from "../../textEdit/readOpenTextEdit";
import { textSlotsOf } from "../../utils/textSlotsOf";
import type { TextEditRange } from "../StyleEntry";
import { readLinkRangeAt } from "./readLinkRangeAt";

/**
 * The open shape editor as the style walks read it: which slot of which object it
 * is editing, the draft it holds, and the stretch of it a per-range edit would
 * land on.
 */
export type StyleTextEdit = {
	/** The object being edited. */
	objectId: string;
	/** The slot being edited; a key of that object's `text`. */
	textSlotId: string;
	/** The draft body the editor draws, which the committed slot does not yet hold. */
	draft: RichText;
	/** The stretch the edit lands on, null when it is not a per-range one (see `StyleContext.textEditRange`). */
	range: TextEditRange | null;
};

/**
 * The open shape editor, for both style walks: the one place they read
 * the draft from, so writing a style and reporting it cannot disagree
 * about what is being edited.
 *
 * This also owns the rule for which stretch an edit lands on. A selected one, as
 * a rule: a collapsed (or unreported) selection has no characters to address. The
 * `link` intent is the exception, a caret standing in a link meaning that link
 * (readLinkRangeAt). No stretch of a text held as a plain string alone is one to
 * style (isPlainText: a body written in a source language): a run laid over part
 * of it would be dropped on save and never drawn. Where there is no stretch, the
 * edit takes the whole slot instead.
 *
 * @param state - The canvas state; its `mode` and the selection that owns it are read
 * @param intentKind - The intent the edit writes or reads, which decides the stretch and nothing else
 * @returns The edit, or null when no editor is open
 */
export const readOpenTextEditForStyle = (
	state: Pick<CanvasControllerState, "mode" | "selection" | "objects">,
	intentKind: string,
): StyleTextEdit | null => {
	const openEdit = readOpenTextEdit(state);
	if (openEdit === null) {
		return null;
	}
	const {
		object,
		textSlotId,
		draft: { text, selection },
	} = openEdit;
	const textType = object.features?.text;
	const stretch =
		selection !== undefined && textType !== undefined && !isPlainText(textType)
			? readStyledStretch(text, selection, intentKind)
			: null;
	return {
		objectId: object.id,
		textSlotId,
		draft: text,
		range:
			stretch === null
				? null
				: {
						objectId: object.id,
						textSlotId,
						start: stretch.start,
						end: stretch.end,
					},
	};
};

/** The stretch of the draft an intent of `intentKind` lands on, null for the whole slot. */
const readStyledStretch = (
	draft: RichText,
	selection: { start: number; end: number },
	intentKind: string,
): { start: number; end: number } | null => {
	if (selection.start < selection.end) {
		return selection;
	}
	return intentKind === "link" ? readLinkRangeAt(draft, selection.start) : null;
};

/**
 * The object with the editor's draft written into the slot being edited, so an
 * entry reads and writes the text that is on screen rather than the last
 * committed one. The walks graft before handing a target over and read the slot
 * back out afterwards, which is what keeps the draft and the slot one text
 * without any entry knowing an editor exists.
 *
 * @param object - The target the walk is about to hand over; one holding no slots is returned as it stands
 * @param edit - The open edit, as {@link readOpenTextEditForStyle} read it; its `objectId` is the caller's to match
 * @returns The grafted object, or `object` itself when the slot already holds the
 *   draft — which it does until the first keystroke, and again whenever it is
 *   typed back, so an untyped session leaves every target's reference alone
 */
export const graftStyleTextEdit = (
	object: ObjectState,
	edit: StyleTextEdit,
): ObjectState => {
	const slots = textSlotsOf(object);
	if (slots === undefined) {
		return object;
	}
	if (isSameRichText(readRichTextSlot(slots, edit.textSlotId), edit.draft)) {
		return object;
	}
	return {
		...object,
		text: writeRichTextSlot(slots, edit.textSlotId, edit.draft),
	} as ObjectState;
};
