import { calcOpeningViewport } from "./calcOpeningViewport";
import type {
	CanvasDocumentsState,
	EmbeddedCanvasStateReader,
	OpenedCanvasStep,
} from "./CanvasDocumentsTypes";
import { createOpenedCanvas } from "./createOpenedCanvas";
import { readDocAtPath } from "./readDocAtPath";
import type { CanvasControllerState } from "../CanvasTypes";
import type { CanvasRegistries } from "../registries/CanvasRegistries";
import { closeStencilPopups } from "../utils/uiState/closeStencilPopups";
import { NORMAL_MODE } from "../utils/uiState/normalMode";

/**
 * The main document as it waits under an opened one: an armed drawing tool,
 * an open picker and a coasting view are put away, so that none of them is there on
 * coming back.
 */
const settleBehindOpenedCanvas = (
	main: CanvasControllerState,
): CanvasControllerState => ({
	...main,
	mode: NORMAL_MODE,
	pathPreview: null,
	inertialScrolling: false,
	isPressHeld: false,
	isPanKeyHeld: false,
	contextMenuPosition: null,
	objectMenuOpenId: null,
	...closeStencilPopups(),
});

/**
 * Opens a `canvas` object's document on a screen of its own, framed whole
 * (calcOpeningViewport) on a screen the size of the one in sight, which it takes the
 * place of: the main document's stays under it, that of a canvas opened before is
 * left, to be built anew on the way back (reopenOuterCanvas).
 *
 * @param documents - What was committed in a canvas opened already is in `main`
 * @param canvasId - The object to open, of the document in sight
 * @param embeddedRegistries - The registries the opened document is edited with
 *   (deriveEmbeddedCanvasRegistries)
 * @param readEmbeddedState - Gives the document mapped, as its frame has drawn it
 * @returns `documents` itself when the id names no `canvas` object of that document
 */
export const openEmbeddedCanvas = (
	documents: CanvasDocumentsState,
	canvasId: string,
	embeddedRegistries: CanvasRegistries,
	readEmbeddedState: EmbeddedCanvasStateReader,
): CanvasDocumentsState => {
	const { opened } = documents;
	const leftViewport = (opened?.state ?? documents.main).viewport;
	const outerSteps: readonly OpenedCanvasStep[] =
		opened === null
			? []
			: opened.path.with(-1, {
					canvasId: opened.path[opened.path.length - 1].canvasId,
					viewport: leftViewport,
				});
	const path = [...outerSteps, { canvasId, viewport: null }];
	const doc = readDocAtPath(
		documents.main.objects,
		path.map((step) => step.canvasId),
		readEmbeddedState,
	);
	if (doc === null) {
		return documents;
	}
	const main =
		opened === null ? settleBehindOpenedCanvas(documents.main) : documents.main;
	const openKey = documents.openCount + 1;
	return {
		main,
		opened: createOpenedCanvas(
			main,
			path,
			openKey,
			doc,
			(objects) =>
				calcOpeningViewport(
					doc.view,
					objects,
					leftViewport,
					embeddedRegistries,
				),
			readEmbeddedState,
		),
		openCount: openKey,
		awaitedHostHistoryCount: 0,
	};
};
