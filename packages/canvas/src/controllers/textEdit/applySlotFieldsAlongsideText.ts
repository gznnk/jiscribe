import type { TextEditDraft } from "../CanvasTypes";

/**
 * The slot with a session's fields written alongside the text merged in
 * (TextEditDraft.slotFieldsAlongsideText): each key replaces what the slot
 * holds under it, nothing merged deeper. The one merge the draft drawing
 * (graftTextEditDraft) and the commit (commitTextEditIfNeeded) share, so what
 * is drawn while typing is what the commit writes.
 *
 * @param slot - The slot the session is open on
 * @param fields - The draft's slot fields; undefined hands `slot` back as it is
 * @returns A fresh slot when there are fields, `slot` itself otherwise
 */
export const applySlotFieldsAlongsideText = <
	TSlot extends Readonly<Record<string, unknown>>,
>(
	slot: TSlot,
	fields: TextEditDraft["slotFieldsAlongsideText"],
): TSlot => (fields === undefined ? slot : { ...slot, ...fields });
