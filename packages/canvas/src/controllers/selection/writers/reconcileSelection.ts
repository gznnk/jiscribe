import { isTransformedFrame } from "@jiscribe/geometry";

import type { ObjectPartKindRegistry } from "../../../rendering/objects/registry/ObjectPartKindRegistry";
import type { ObjectState } from "../../../states/objects/base/ObjectState";
import { isTextStyleState } from "../../../states/objects/base/TextStyleState";
import { isPolyGeometryState } from "../../../states/objects/utils/isPolyGeometryState";
import type { CanvasControllerState, TextEditDraft } from "../../CanvasTypes";
import { NORMAL_MODE } from "../../utils/uiState/normalMode";
import { readTextEditDraft } from "../../utils/uiState/readTextEditDraft";
import type { ObjectPartSelection } from "../CanvasSelection";
import { isTextSlotPart } from "../readers/isTextSlotPart";
import { readSelectionKey } from "../readers/readSelectionKey";

/**
 * Whether the part selection still describes something real: its object is the
 * sole selection and alive, its kind is registered for that object's type, and
 * both ends of every range still name a part of it.
 */
const isPartSelectionLive = (
	target: ObjectState | undefined,
	part: ObjectPartSelection,
	objectPartKind: ObjectPartKindRegistry,
): boolean => {
	if (target === undefined) {
		return false;
	}
	const definition = objectPartKind.get(target.type, part.kind);
	if (definition === undefined) {
		return false;
	}
	return part.ranges.every(
		(range) =>
			definition.has(target, range.anchorId) &&
			definition.has(target, range.focusId),
	);
};

/**
 * Whether the part is the pick of the slot the open text edit is on, and the
 * owner still holds that slot in its `text`. Such a pick lives with the session
 * rather than by `has`: a kind may refuse a slot as a part while it is empty (a
 * connector's label), and the editor typing into it must keep it picked.
 */
const isPickOfOpenTextEditSlot = (
	target: ObjectState | undefined,
	part: ObjectPartSelection,
	draft: TextEditDraft | null,
): boolean => {
	if (
		draft === null ||
		!isTextSlotPart(part) ||
		!isTextStyleState(target) ||
		target.text === undefined
	) {
		return false;
	}
	const slots = target.text;
	// hasOwnProperty rather than a lookup, as the slot part kind checks it.
	return part.ranges.every(
		(range) =>
			range.anchorId === range.focusId &&
			Object.prototype.hasOwnProperty.call(slots, range.focusId),
	);
};

/**
 * Whether the object the session is open over can still hold it: present, and
 * holding text slots to write back into.
 */
const isTextEditOwnerLive = (target: ObjectState | undefined): boolean =>
	target !== undefined && isTextStyleState(target) && target.text !== undefined;

/**
 * Whether the poly rotation still frames the sole selected object: a shape of
 * the poly geometry (a polygon, a polyline; isPolyGeometryState), framed by its
 * outline, that is still there.
 */
const isSelectionPolyRotationLive = (
	state: CanvasControllerState,
	objectId: string,
): boolean => {
	const { objectIds } = state.selection;
	if (objectIds.length !== 1 || objectIds[0] !== objectId) {
		return false;
	}
	const target = state.objects[objectId];
	return (
		target !== undefined &&
		!isTransformedFrame(target) &&
		isPolyGeometryState(target)
	);
};

/** The part selection and the open text edit half of reconcileSelection. */
const reconcilePartAndTextEdit = (
	state: CanvasControllerState,
	objectPartKind: ObjectPartKindRegistry,
): CanvasControllerState => {
	const { objectIds, part } = state.selection;
	const draft = readTextEditDraft(state);
	if (part === null && draft === null) {
		return state;
	}

	const target =
		objectIds.length === 1 ? state.objects[objectIds[0]] : undefined;
	const isPartLive =
		part === null ||
		isPartSelectionLive(target, part, objectPartKind) ||
		isPickOfOpenTextEditSlot(target, part, draft);
	// The session is written back to the slot the part names, so it goes with
	// that part.
	const isTextEditLive =
		draft === null ||
		(isTextEditOwnerLive(target) && isPartLive && isTextSlotPart(part));
	if (isPartLive && isTextEditLive) {
		return state;
	}

	return {
		...state,
		selection: isPartLive
			? state.selection
			: { ...state.selection, part: null },
		mode: isTextEditLive ? state.mode : NORMAL_MODE,
	};
};

/** The half of reconcileSelection on the request for the link field's focus. */
const reconcileLinkFieldFocusRequest = (
	state: CanvasControllerState,
): CanvasControllerState => {
	const { linkFieldFocusRequest, selection } = state;
	// Absent from a state built without it (a test fixture), read as null.
	if (
		linkFieldFocusRequest == null ||
		readSelectionKey(linkFieldFocusRequest) === readSelectionKey(selection)
	) {
		return state;
	}
	return { ...state, linkFieldFocusRequest: null };
};

/**
 * Brings the selection and what hangs off it — the parts picked below the object,
 * the open text edit, the angle of a polygon's or polyline's frame and the request
 * for the link field's focus — back in line with the state the action just produced.
 * The safety net every reducer branch that rewrites `selection` or `objects` runs
 * (the way `reconcileObjectContentSizes` is), and so the reason the readers may
 * take those invariants for granted instead of each validating them again:
 * `state.selection.part` is live wherever it is read, and `readOpenTextEdit`
 * can throw on a session that does not pair with its selection rather than
 * quietly returning nothing.
 *
 * Four things are reconciled, each dropped whole rather than narrowed:
 * - the part selection, once its object is not the sole selection, is gone, does
 *   not declare the selection's `kind`, or no longer holds an end of one of its
 *   ranges (`has`). The one exception is the pick of the slot a text edit is
 *   open on, which lives as long as the session does while the owner holds the
 *   slot in its `text`, whatever `has` says (a connector's label, which is no
 *   part while empty)
 * - the open text edit, once no object can hold it: the selection is not one
 *   live object, its object holds no text slots, or `selection.part` is no
 *   longer the live textSlot pick naming the slot it was being written to,
 *   whether it was dropped here or some writer left a part of another kind (or
 *   none) behind. Discarded, not committed: there is nowhere left to write the
 *   draft
 * - `selectionPolyRotation`, once its object is not the sole selection, is gone,
 *   or is no longer a polygon or polyline
 * - `linkFieldFocusRequest`, once the selection reconciled above is not the one it
 *   was made for, compared by content (readSelectionKey)
 *
 * Catches what is gone, not what was renumbered: an operation that renumbers a
 * kind's ids rewrites or clears the selection itself (see ObjectPartSelection).
 *
 * @param state - The state just produced by an action, whose selection or open
 *   edit may name something the same action removed
 * @param objectPartKind - Per-canvas registry of part kinds, asked for the
 *   selection's own `kind` under the selected object's type; a type that declares
 *   no such kind has no parts to select, so the selection is dropped
 * @returns `state` itself (same reference) when nothing has to change, which is
 *   what keeps memoized readers from re-rendering; otherwise a copy with what died nulled
 */
export const reconcileSelection = (
	state: CanvasControllerState,
	objectPartKind: ObjectPartKindRegistry,
): CanvasControllerState => {
	const reconciledState = reconcileLinkFieldFocusRequest(
		reconcilePartAndTextEdit(state, objectPartKind),
	);
	const { selectionPolyRotation } = reconciledState;
	// Absent from a state built without it (a test fixture), read as null.
	if (
		selectionPolyRotation == null ||
		isSelectionPolyRotationLive(reconciledState, selectionPolyRotation.objectId)
	) {
		return reconciledState;
	}
	return { ...reconciledState, selectionPolyRotation: null };
};
