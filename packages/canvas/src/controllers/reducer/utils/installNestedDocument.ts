import { readTextMeasurementGeneration } from "@jiscribe/doc";

import type { Viewport } from "../../../rendering/Viewport";
import type {
	CanvasControllerState,
	DocSnapshotSource,
	EnteredCanvas,
} from "../../CanvasTypes";
import { replaceDocumentFields } from "../../utils/documentFields";
import { resetUiState } from "../../utils/uiState/resetUiState";

/**
 * Makes a nested document the one being edited, dropping everything transient
 * that pointed into the document before it, the selection included. No edit: no
 * history entry, no `commitVersion`, no save request; it ends a run of coalesced
 * edits, so one before never merges with one after.
 *
 * @param state - The state whose document is replaced
 * @param source - The nested document, measured under the current text
 *   measurement generation
 * @param enteredCanvas - The canvas object it belongs to and how it is drawn;
 *   `outer` measured under the current generation too
 * @param viewport - The view in the nested document's space
 */
export const installNestedDocument = (
	state: CanvasControllerState,
	source: DocSnapshotSource,
	enteredCanvas: Omit<EnteredCanvas, "outerTextMeasurementGeneration">,
	viewport: Viewport,
): CanvasControllerState => ({
	...replaceDocumentFields(state, source),
	...resetUiState(),
	viewport,
	historyCoalesce: { recorded: null, pending: null },
	enteredCanvas: {
		...enteredCanvas,
		outerTextMeasurementGeneration: readTextMeasurementGeneration(),
	},
});
