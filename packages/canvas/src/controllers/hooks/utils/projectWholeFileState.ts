import type { ExportableCanvasState } from "./resolveExportOptions";
import { composeWholeFileSource } from "../../history/projectSnapshotToScope";
import type { ICanvasRegistries } from "../../registries/ICanvasRegistries";
import { pickDocumentFields } from "../../utils/documentFields";
import { composeOuterDocument } from "../../utils/enteredCanvas/composeOuterDocument";
import { mapViewportOutOfFrameUnclamped } from "../../utils/enteredCanvas/mapViewportThroughFit";

/**
 * The state a `wholeFile` export draws and measures: what would be on the canvas
 * were the person outside, looking at the same place. The document is the one
 * leaving would install, a drag or a text edit in progress left out; the view may
 * lie outside the zoom range of a document edited from outside.
 *
 * @param state - The state as it stands; neither it nor its history is written
 *   to, and no frame object is stored for the entry read (composeWholeFileSource)
 * @param registries - The canvas's registries: the mapper builds the frame's
 *   nested document, the resizers measure the outer one again after a font landed
 * @returns `state` itself with nobody inside a canvas object
 */
export const projectWholeFileState = (
	state: ExportableCanvasState,
	registries: Pick<ICanvasRegistries, "objectMapper" | "objectContentResizer">,
): ExportableCanvasState => {
	const { enteredCanvas, history, viewport } = state;
	if (enteredCanvas === null) {
		return state;
	}
	const committedFrame = composeWholeFileSource(
		history.present,
		registries.objectMapper,
	).objects[enteredCanvas.frameId];
	return {
		...pickDocumentFields(
			composeOuterDocument(enteredCanvas, committedFrame, registries),
		),
		viewport: mapViewportOutOfFrameUnclamped(viewport, enteredCanvas.fit),
		enteredCanvas: null,
		history,
	};
};
