import { isSameRichText } from "@jiscribe/doc/rules/text/rich/richText";

import { applySlotFieldsAlongsideText } from "./applySlotFieldsAlongsideText";
import { readOpenTextEdit } from "./readOpenTextEdit";
import type { ObjectState } from "../../states/objects/base/ObjectState";
import type { TextStyleState } from "../../states/objects/base/TextStyleState";
import {
	readRichTextSlot,
	writeRichTextSlot,
} from "../../states/objects/types/TextSlots";
import type { ObjectContentResizerRegistry } from "../../states/registry/ObjectContentResizerRegistry";
import type { CanvasControllerState } from "../CanvasTypes";

/**
 * Re-derives where other objects are drawn once the edited object's box follows
 * the draft: the children a parent places from their boxes (a stack moving down
 * as one of them grows). Draft only, like the graft it follows: it is not a
 * settle step, and what it writes never reaches the committed state, whose
 * settling writes the same values when the edit commits.
 *
 * @param objects - The grafted map, the edited object already resized to its draft;
 *   made for this call and held by no one else, so the placement may write into it
 * @param editedId - The object the draft is grafted onto
 * @returns The map to draw: `objects` itself, written into or not, or a new one
 */
export type DraftPlacement = (
	objects: Record<string, ObjectState>,
	editedId: string,
) => Record<string, ObjectState>;

/**
 * Grafts the in-progress editor text onto the object being edited, producing the
 * objects map the rendering, editor-placement and menu-anchoring layers read.
 * Geometry derived from text (the record's title band, a connector label's box,
 * and every region split that follows it) is computed from the slots, so without
 * this graft it would only move once the edit is committed and would jump at
 * that moment.
 *
 * The session's slot fields written alongside the text
 * (`TextEditDraft.slotFieldsAlongsideText`, a connector label's placement while
 * it is created) are grafted too, whether or not the text has moved yet: they
 * are where the editor opens, so leaving them out until the first keystroke
 * would jump it then.
 *
 * Draft only: the result never reaches the committed state (the reducer, hit
 * testing and snapping all stay on `state.objects`), and the writes go through
 * the same {@link writeRichTextSlot} and applySlotFieldsAlongsideText the commit
 * uses, so a rows-holding slot takes the split form rather than the joined body.
 *
 * @param state - The committed objects map with the editing session and the
 *   selection that owns it; no session grafts nothing
 * @param contentResizer - The per-canvas content-resizer registry; the edited
 *   object's type is looked up there, and one absent from it is grafted with its
 *   stored box untouched
 * @param placeAroundDraft - Run on the grafted map after the edited object is
 *   resized; omitted = nothing but the edited object is replaced
 * @returns A map with the edited object replaced (and what `placeAroundDraft`
 *   rewrote), or `state.objects` itself when there is nothing to graft
 *   (unchanged reference, so downstream memos hold)
 */
export const graftTextEditDraft = (
	state: Pick<CanvasControllerState, "objects" | "selection" | "mode">,
	contentResizer: ObjectContentResizerRegistry,
	placeAroundDraft?: DraftPlacement,
): Record<string, ObjectState> => {
	const { objects } = state;
	const openEdit = readOpenTextEdit(state);
	if (openEdit === null) {
		return objects;
	}
	const {
		object: target,
		textSlotId: slotId,
		draft: { text: draftText, slotFieldsAlongsideText },
	} = openEdit;

	// The draft equals the committed body until the first keystroke (and again
	// whenever it is typed back), so the identity is kept through both.
	const isTextUnchanged = isSameRichText(
		readRichTextSlot(target.text, slotId),
		draftText,
	);
	if (isTextUnchanged && slotFieldsAlongsideText === undefined) {
		return objects;
	}

	const slotsWithFields = {
		...target.text,
		[slotId]: applySlotFieldsAlongsideText(
			target.text[slotId],
			slotFieldsAlongsideText,
		),
	};
	const grafted: ObjectState & TextStyleState = {
		...target,
		text: isTextUnchanged
			? slotsWithFields
			: writeRichTextSlot(slotsWithFields, slotId, draftText),
	};

	const resizeToContent = contentResizer.get(grafted.type);
	const graftedObjects = {
		...objects,
		[target.id]: resizeToContent ? resizeToContent(grafted, {}) : grafted,
	};
	return placeAroundDraft
		? placeAroundDraft(graftedObjects, target.id)
		: graftedObjects;
};
