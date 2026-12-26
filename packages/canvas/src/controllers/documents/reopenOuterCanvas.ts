import type {
	CanvasDocumentsState,
	EmbeddedCanvasStateReader,
	OpenedCanvas,
} from "./CanvasDocumentsTypes";
import { createOpenedCanvas } from "./createOpenedCanvas";
import { readDocAtPath } from "./readDocAtPath";
import type { CanvasControllerState } from "../CanvasTypes";

/**
 * Puts the canvas around the opened one back on screen, looked at from where it was
 * left, nothing selected. It counts as an opening of its own, so what the screen left
 * behind still sends is dropped.
 *
 * @param documents - `awaitedHostHistoryCount` is handed on as it is
 * @param opened - The canvas being left
 * @param sourceMain - The main document the outer canvas is read from; holds every
 *   canvas around the opened one
 * @param readEmbeddedState - Gives an embedded document mapped, as its frame draws it
 * @returns null when the opened canvas is an object of the main document, which is
 *   then what to go back to
 */
export const reopenOuterCanvas = (
	documents: CanvasDocumentsState,
	opened: OpenedCanvas,
	sourceMain: CanvasControllerState,
	readEmbeddedState: EmbeddedCanvasStateReader,
): (CanvasDocumentsState & { opened: OpenedCanvas }) | null => {
	const outerSteps = opened.path.slice(0, -1);
	const outerStep = outerSteps.at(-1);
	if (outerStep === undefined) {
		return null;
	}
	const { viewport: outerViewport } = outerStep;
	const outerDoc = readDocAtPath(
		sourceMain.objects,
		outerSteps.map(({ canvasId }) => canvasId),
		readEmbeddedState,
	);
	if (outerDoc === null || outerViewport === null) {
		throw new Error(
			`the canvas "${outerStep.canvasId}" around the opened one is not there to go back to`,
		);
	}
	const { width, height } = opened.state.viewport;
	const openKey = documents.openCount + 1;
	return {
		...documents,
		opened: createOpenedCanvas(
			documents.main,
			[...outerSteps.slice(0, -1), { ...outerStep, viewport: null }],
			openKey,
			outerDoc,
			// The screen may have been resized since it was left.
			() => ({
				...outerViewport,
				width,
				height,
			}),
			readEmbeddedState,
		),
		openCount: openKey,
	};
};
