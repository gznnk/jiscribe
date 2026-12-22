import type { CanvasControllerState } from "../../CanvasTypes";
import { projectSnapshotOutside } from "../../history/projectSnapshotToScope";
import type { CanvasRegistries } from "../../registries/CanvasRegistries";
import { replaceDocumentFields } from "../../utils/documentFields";
import { mapViewportOutOfFrame } from "../../utils/enteredCanvas/mapViewportThroughFit";
import { remeasureDocSourceIfStale } from "../../utils/remeasureDocSourceIfStale";
import { EMPTY_SELECTION } from "../../utils/uiState/emptySelection";
import { isPreviewing } from "../../utils/uiState/previewState";
import { resetUiState } from "../../utils/uiState/resetUiState";

/**
 * Puts the outer document back as the one being edited, its frame holding the
 * nested document as committed, the view mapped back out and the frame
 * selected (nothing, in preview). No edit of its own: no history entry, no
 * `commitVersion`, no save request; it ends a run of coalesced edits.
 *
 * What is written back is the present history entry, never the live objects,
 * which may hold an uncommitted preview. Whatever is to be kept is therefore
 * committed and recorded before this runs (requestLeaveCanvas).
 *
 * @param state - A settled state whose edits are recorded; the result is not to
 *   be settled against it, since its objects are another document's
 * @param registries - The canvas's registries
 * @returns `state` itself when nobody is inside a canvas
 */
export const leaveCanvas = (
	state: CanvasControllerState,
	registries: CanvasRegistries,
): CanvasControllerState => {
	const { enteredCanvas } = state;
	if (enteredCanvas === null) {
		return state;
	}
	const { frameId } = enteredCanvas;
	const outer = remeasureDocSourceIfStale(
		{
			source: enteredCanvas.outer,
			textMeasurementGeneration: enteredCanvas.outerTextMeasurementGeneration,
		},
		registries,
	);
	const committedFrame = projectSnapshotOutside(
		state.history.present,
		registries.objectMapper,
	).source.objects[frameId];
	return {
		...replaceDocumentFields(
			state,
			committedFrame === outer.objects[frameId]
				? outer
				: {
						...outer,
						objects: { ...outer.objects, [frameId]: committedFrame },
					},
		),
		...resetUiState(),
		selection: isPreviewing(state)
			? EMPTY_SELECTION
			: { objectIds: [frameId], part: null },
		viewport: mapViewportOutOfFrame(state.viewport, enteredCanvas.fit),
		historyCoalesce: { recorded: null, pending: null },
		enteredCanvas: null,
	};
};
