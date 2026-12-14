import type { ObjectState } from "../../../states/objects/base/ObjectState";
import type { TextStyleState } from "../../../states/objects/base/TextStyleState";
import { isTextStyleState } from "../../../states/objects/base/TextStyleState";
import {
	getFirstTextSlotId,
	readRichTextSlot,
} from "../../../states/objects/types/TextSlots";
import { isTextSlotPart } from "../../selection/readers/isTextSlotPart";
import { readActivePartFocusId } from "../../selection/readers/readActivePartFocusId";
import { selectTextSlot } from "../../selection/writers/selectTextSlot";
import { closeStencilPopups } from "../../utils/uiState/closeStencilPopups";
import { readDrawPath } from "../../utils/uiState/readDrawPath";
import type { ExecutableCommand } from "../CommandTypes";

/**
 * Whether the shape can start text editing.
 * Only shapes that hold text (features.text, in either shape) qualify; the
 * structural guard supplements this by checking value validity. isTextStyleState
 * alone is a loose guard that only checks the text attributes are internally
 * consistent, so it would also pass shapes with no text at all (svg / polyline /
 * polygon, etc.); this aligns on the same features.text criterion the style
 * tables gate the text intents with (textStyleTable).
 */
const canEditText = (
	object: ObjectState | undefined,
): object is ObjectState & TextStyleState =>
	object != null &&
	object.features?.text !== undefined &&
	isTextStyleState(object);

export const StartTextEditCommand: ExecutableCommand = {
	id: "start-text-edit",
	label: { en: "Start Text Editing", ja: "テキスト編集を開始" },
	category: "edit",
	shortcuts: {
		default: [{ code: "Enter" }],
	},

	canExecute(state) {
		// Cannot execute while text editing is already in progress. An armed
		// drawing tool does not block it: the session replaces it (CanvasMode).
		// A path it is placing does, whatever is selected: Enter finishes the path
		// (FinishPathDrawCommand).
		if (state.mode.kind === "textEdit" || readDrawPath(state) !== null) {
			return false;
		}

		// Single selection only
		if (state.selection.objectIds.length !== 1) {
			return false;
		}

		return canEditText(state.objects[state.selection.objectIds[0]]);
	},

	execute(state) {
		const objectId = state.selection.objectIds[0];
		const targetObject = state.objects[objectId];

		if (!canEditText(targetObject)) {
			return state;
		}

		// Enter carries no pointer position, so the slot already selected one level
		// below the object decides, falling back to the first slot when none is
		// (nothing picked, or a part of another kind). The editor opens on one slot,
		// so a range opens it on the slot the last gesture moved to.
		const { part } = state.selection;
		const slotId = isTextSlotPart(part)
			? readActivePartFocusId(part)
			: getFirstTextSlotId(targetObject.text);
		if (slotId === undefined) {
			return state;
		}

		return {
			...state,
			// The submenu would pop back on exit, and a shape picker would take the
			// editor's Escape (useCloseOtherShapesPopoverOnEscape).
			objectMenuOpenId: null,
			...closeStencilPopups(),
			// The slot being edited is the selection (see CanvasMode), so the one
			// the fallback picked is written there too; a slot already selected keeps
			// the reference.
			selection: selectTextSlot(state.selection, targetObject, slotId),
			mode: {
				kind: "textEdit",
				draft: {
					text: readRichTextSlot(targetObject.text, slotId),
				},
			},
			// The session replaces an armed tool.
			pathPreview: null,
		};
	},
};
