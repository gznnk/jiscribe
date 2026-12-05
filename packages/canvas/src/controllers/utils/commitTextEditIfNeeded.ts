import {
	isSameRichText,
	isEmptyRichText,
} from "@jiscribe/doc/rules/text/rich/richText";

import { applySlotFieldsAlongsideText } from "./applySlotFieldsAlongsideText";
import { commitPartDeletion } from "./commitPartDeletion";
import { NORMAL_MODE } from "./normalMode";
import { readOpenTextEdit, type OpenTextEdit } from "./readOpenTextEdit";
import { removeUncommittedInsertion } from "./removeUncommittedInsertion";
import { TEXT_SLOT_PART_KIND } from "../../rendering/objects/registry/ObjectPartKindRegistry";
import type { ObjectState } from "../../states/objects/base/ObjectState";
import type { TextStyleState } from "../../states/objects/base/TextStyleState";
import {
	readRichTextSlot,
	writeRichTextSlot,
} from "../../states/objects/types/TextSlots";
import type { CanvasControllerState } from "../CanvasTypes";
import type { ICanvasRegistries } from "../registries/ICanvasRegistries";

/** The registry slice a commit reads: the text slot kind, which says whether the slot outlives its text. */
type CommitTextEditRegistries = Pick<ICanvasRegistries, "objectPartKind">;

/**
 * Ends the editing session only (does not modify any object).
 *
 * @param state - the current canvas controller state
 * @returns a new state with the session closed (`mode` back to normal)
 */
function clearTextEdit(state: CanvasControllerState): CanvasControllerState {
	return { ...state, mode: NORMAL_MODE };
}

/**
 * Commits one text slot of a text-holding object (a rect's body, a connector's
 * label, …). The write-back is slot-generic: a slot holding rows takes the
 * edited body split at its newlines (writeRichTextSlot), and the other slots as
 * well as the slot order are left untouched. The session's slot fields written
 * alongside the text (`TextEditDraft.slotFieldsAlongsideText`) go in with any
 * commit leaving the slot non-empty, whether or not the text changed; with an
 * empty one they are dropped.
 * If nothing changes, it only closes the editing session and leaves commitVersion untouched.
 * An object put in for the session (`TextEditDraft.uncommittedInsertion`) that the
 * commit leaves empty is taken out instead (removeUncommittedInsertion).
 *
 * A commit that takes away a slot the type's `"textSlot"` kind held (`has`
 * true before, false after: a connector's label emptied) lands as a Delete of
 * that slot from the object as it stood would (the kind's `delete`, applied by
 * commitPartDeletion). A kind refusing that deletion, or declaring none, has
 * the written text kept as it is.
 *
 * @param state - the current canvas controller state
 * @param openEdit - the session being committed, read off `state` (readOpenTextEdit): the object,
 *   the slot it holds, and the draft whose body and slot fields are written back
 * @param registries - where the type's `"textSlot"` kind is looked up
 * @returns a new state reflecting the text (if unchanged, only closes the session)
 */
function commitTextSlot(
	state: CanvasControllerState,
	openEdit: OpenTextEdit,
	registries: CommitTextEditRegistries,
): CanvasControllerState {
	const {
		object: target,
		textSlotId: slotId,
		draft: { text, slotFieldsAlongsideText, uncommittedInsertion },
	} = openEdit;
	const slots = target.text;
	const nextSlots = writeRichTextSlot(slots, slotId, text);
	const nextText = readRichTextSlot(nextSlots, slotId);
	if (uncommittedInsertion && isEmptyRichText(nextText)) {
		return removeUncommittedInsertion(state, target.id);
	}
	// Compared after the write rather than against the draft itself, so a
	// difference the slot cannot hold (styling on the newline between two rows)
	// does not commit a slot that reads back unchanged.
	const isTextUnchanged = isSameRichText(
		nextText,
		readRichTextSlot(slots, slotId),
	);
	const appliesSlotFields =
		slotFieldsAlongsideText !== undefined && !isEmptyRichText(nextText);
	if (isTextUnchanged && !appliesSlotFields) {
		return clearTextEdit(state);
	}

	const written: ObjectState & TextStyleState = {
		...target,
		text: appliesSlotFields
			? {
					...nextSlots,
					[slotId]: applySlotFieldsAlongsideText(
						nextSlots[slotId],
						slotFieldsAlongsideText,
					),
				}
			: nextSlots,
	};

	const textSlotKind = registries.objectPartKind.get(
		target.type,
		TEXT_SLOT_PART_KIND,
	);
	const vanishes =
		textSlotKind !== undefined &&
		textSlotKind.has(target, slotId) &&
		!textSlotKind.has(written, slotId);
	const deletion = vanishes
		? (textSlotKind.delete?.(target, [slotId]) ?? null)
		: null;
	if (deletion !== null) {
		return { ...commitPartDeletion(state, deletion), mode: NORMAL_MODE };
	}

	return {
		...state,
		objects: {
			...state.objects,
			[target.id]: written,
		},
		mode: NORMAL_MODE,
		commitVersion: state.commitVersion + 1,
	};
}

/**
 * Commits the active text editing session, if any, into the slot it is open on.
 *
 * @param state - the current canvas controller state
 * @param registries - the canvas's registries; the edited type's `"textSlot"` kind decides whether a commit emptying the slot takes it away (commitTextSlot)
 * @returns a new state reflecting the text (if not editing, returns the original state unchanged)
 */
export function commitTextEditIfNeeded(
	state: CanvasControllerState,
	registries: CommitTextEditRegistries,
): CanvasControllerState {
	if (state.mode.kind !== "textEdit") {
		return state;
	}
	const openEdit = readOpenTextEdit(state);
	if (openEdit === null) {
		return state;
	}
	return commitTextSlot(state, openEdit, registries);
}
