import { isSameRichText } from "@jiscribe/doc/model/objects/types/text/RichText";
import type { Point } from "@jiscribe/geometry";

import { applySlotFieldsAlongsideText } from "./applySlotFieldsAlongsideText";
import { collectDescendantIds } from "./collectDescendantIds";
import { readOpenTextEdit } from "./readOpenTextEdit";
import type { ObjectState } from "../../states/objects/base/ObjectState";
import type { TextStyleState } from "../../states/objects/base/TextStyleState";
import {
	readRichTextSlot,
	writeRichTextSlot,
} from "../../states/objects/types/TextSlots";
import type { ObjectContentResizerRegistry } from "../../states/registry/ObjectContentResizerRegistry";
import { findParentFlow } from "../../states/utils/containerState";
import { settleFlowState } from "../../states/utils/settleFlowState";
import type { CanvasControllerState } from "../CanvasTypes";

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
 * An edited text a flow stacks is settled with its flow (settleFlowState), so
 * the paragraphs below it move down as it grows while it is typed.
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
 * @param previousDraftObjects - What the previous call returned for the same
 *   session, if any: an object of the edited text's flow that comes out holding
 *   the value it held there is handed back as that very object. Omitted, every
 *   object the flow moved is a new one
 * @returns A map with only the edited object replaced (and, in a flow, what the
 *   flow moves to make room for it), or `state.objects` itself when there is
 *   nothing to graft (unchanged reference, so downstream memos hold)
 */
export const graftTextEditDraft = (
	state: Pick<CanvasControllerState, "objects" | "selection" | "mode">,
	contentResizer: ObjectContentResizerRegistry,
	previousDraftObjects?: Readonly<Record<string, ObjectState>>,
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
	const flow = findParentFlow(objects, target);
	if (flow !== undefined) {
		settleFlowState(graftedObjects, flow.id, contentResizer);
		if (previousDraftObjects !== undefined) {
			keepUnmovedDraftObjects(graftedObjects, objects, previousDraftObjects, [
				flow.id,
				...collectDescendantIds(flow.id, objects),
			]);
		}
	}
	return graftedObjects;
};

/** Whether two states hold the same value in every field, a list of points compared point by point. */
const isSameDraftObject = (left: ObjectState, right: ObjectState): boolean => {
	const leftRecord = left as unknown as Record<string, unknown>;
	const rightRecord = right as unknown as Record<string, unknown>;
	const keys = Object.keys(leftRecord);
	if (keys.length !== Object.keys(rightRecord).length) {
		return false;
	}
	return keys.every((key) => {
		const leftValue = leftRecord[key];
		const rightValue = rightRecord[key];
		if (leftValue === rightValue) {
			return true;
		}
		return (
			key === "points" &&
			Array.isArray(leftValue) &&
			Array.isArray(rightValue) &&
			isSamePoints(leftValue as Point[], rightValue as Point[])
		);
	});
};

const isSamePoints = (
	left: readonly Point[],
	right: readonly Point[],
): boolean =>
	left.length === right.length &&
	left.every(
		(point, index) => point.x === right[index].x && point.y === right[index].y,
	);

/**
 * Puts back the object the previous keystroke's draft held for every id of the flow
 * the settle rewrote to the very value it held then, so only what the keystroke
 * actually moved is a new object: the renders, the connector memos and the culling
 * cache keyed on identity hit for the rest of the column.
 */
const keepUnmovedDraftObjects = (
	graftedObjects: Record<string, ObjectState>,
	committedObjects: Record<string, ObjectState>,
	previousDraftObjects: Readonly<Record<string, ObjectState>>,
	ids: readonly string[],
): void => {
	for (const id of ids) {
		const settledObject = graftedObjects[id];
		const previousObject = previousDraftObjects[id];
		if (
			settledObject !== undefined &&
			previousObject !== undefined &&
			settledObject !== committedObjects[id] &&
			settledObject !== previousObject &&
			isSameDraftObject(settledObject, previousObject)
		) {
			graftedObjects[id] = previousObject;
		}
	}
};
