import type { RichText } from "@jiscribe/doc/model/objects/types/text/RichText";
import { isSameRichText } from "@jiscribe/doc/model/objects/types/text/RichText";
import { isPlainText } from "@jiscribe/doc/model/objects/types/text/TextType";

import type { ObjectState } from "../../../states/objects/base/ObjectState";
import {
	readRichTextSlot,
	writeRichTextSlot,
} from "../../../states/objects/types/TextSlots";
import type { CanvasControllerState } from "../../CanvasTypes";
import { readOpenTextEdit } from "../../utils/readOpenTextEdit";
import { textSlotsOf } from "../../utils/textSlotsOf";
import type { TextEditRange } from "../StyleEntry";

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
	/** The selected stretch, null when the edit is not a per-range one (see `StyleContext.textEditRange`). */
	range: TextEditRange | null;
};

/**
 * The open shape editor, for both style walks: the one place they read
 * the draft from, so writing a style and reporting it cannot disagree
 * about what is being edited.
 *
 * This also owns the rule for when a selected stretch is one to style at all. A
 * collapsed (or unreported) selection is not, there being no characters to
 * address. Neither is any stretch of a text held as a plain string alone
 * (isPlainText: a body written in a source language, a connector's label): a
 * run laid over part of it would be dropped on save and never drawn, and the
 * edit takes the whole slot instead.
 *
 * @param state - The canvas state; its `mode` and the selection that owns it are read
 * @returns The edit, or null when no editor is open
 */
export const readOpenTextEditForStyle = (
	state: Pick<CanvasControllerState, "mode" | "selection" | "objects">,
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
	const isStyleableStretch =
		selection !== undefined &&
		selection.start < selection.end &&
		textType !== undefined &&
		!isPlainText(textType);
	return {
		objectId: object.id,
		textSlotId,
		draft: text,
		range: isStyleableStretch
			? {
					objectId: object.id,
					textSlotId,
					start: selection.start,
					end: selection.end,
				}
			: null,
	};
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
