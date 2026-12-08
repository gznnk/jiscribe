import type { ObjectState } from "../../states/objects/base/ObjectState";
import {
	isTextStyleState,
	type TextStyleState,
} from "../../states/objects/base/TextStyleState";
import type { TextSlots } from "../../states/objects/types/TextSlots";
import type { CanvasControllerState, TextEditDraft } from "../CanvasTypes";
import { isTextSlotPart } from "../selection/partKinds/textSlotPartKind";
import { readActivePartFocusId } from "../selection/readers/readActivePartFocusId";

/**
 * The open editing session paired with what it is editing: the draft off
 * `mode`, the owner off `selection`.
 */
export type OpenTextEdit = {
	/** The object being edited, as it stands in the `objects` map that was read; it holds slots. */
	object: ObjectState & TextStyleState & { text: TextSlots };
	/** The slot being edited; a key of `object.text`. */
	textSlotId: string;
	/** The session's draft as `mode` holds it (see `TextEditDraft`). */
	draft: TextEditDraft;
};

/** Whether the object holds keyed text at all, the one shape a session can be open on. */
const isTextSlotsOwner = (
	value: ObjectState,
): value is OpenTextEdit["object"] =>
	isTextStyleState(value) && value.text !== undefined;

/**
 * Reads the open text-editing session together with the selection that owns it.
 * The entry point for a reader that needs what is being edited, so the draft
 * and its owner are never taken from two places; the draft alone is
 * readTextEditDraft.
 *
 * @param state - The controller state, read for the draft (`mode`), the
 *   owner (`selection`) and the object it names; `objects` may be the draft map
 *   the rendering side grafts, which holds the same ids and slots
 * @returns null when no session is open; otherwise the draft with its owner
 * @throws When the state breaks one of the invariants `CanvasMode` documents
 *   — the owner is not a lone selected object, holds no slot to edit, or its
 *   `selection.part` is no textSlot pick naming a slot the object holds.
 *   Unreachable for a
 *   state the reducer has handed on, which closes such a session on the way out
 *   (`reconcileSelection`); returning null instead would make the editor vanish
 *   with nothing to trace it back to
 */
export const readOpenTextEdit = (
	state: Pick<CanvasControllerState, "mode" | "selection" | "objects">,
): OpenTextEdit | null => {
	const { mode, selection, objects } = state;
	if (mode.kind !== "textEdit") {
		return null;
	}

	const { objectIds, part } = selection;
	if (objectIds.length !== 1) {
		throw new Error(
			`Text edit is open over ${objectIds.length} selected objects, which cannot own it`,
		);
	}
	const objectId = objectIds[0];
	const owner = objects[objectId];
	if (owner === undefined) {
		throw new Error(
			`Text edit is open over a selected object that is gone: ${objectId}`,
		);
	}

	if (!isTextSlotsOwner(owner)) {
		throw new Error(
			`Text edit is open over an object holding no text slots: ${objectId}`,
		);
	}
	if (!isTextSlotPart(part)) {
		throw new Error(
			`Text edit is open over ${objectId} with no text slot picked below it`,
		);
	}
	const slotId = readActivePartFocusId(part);
	// hasOwnProperty rather than a lookup, as the slot part kind checks it
	// (createTextSlotPartKindDefinition): "toString" names an Object.prototype
	// member on every slot map, and a slot is not that.
	if (!Object.prototype.hasOwnProperty.call(owner.text, slotId)) {
		throw new Error(
			`Text edit is open on a slot ${objectId} does not hold: ${slotId}`,
		);
	}

	return {
		object: owner,
		textSlotId: slotId,
		draft: mode.draft,
	};
};
