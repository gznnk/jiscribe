import { calcOpeningViewport } from "./calcOpeningViewport";
import type {
	CanvasDocumentsState,
	EmbeddedCanvasStateReader,
} from "./CanvasDocumentsTypes";
import { shareAcrossDocuments } from "./shareAcrossDocuments";
import { isEmbeddedCanvasState } from "../../states/objects/primitives/canvas/EmbeddedCanvasState";
import type { CanvasControllerState } from "../CanvasTypes";
import { createControllerStateFrom } from "../reducer/createInitialControllerState";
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
 * (calcOpeningViewport) on a screen of the main one's size, which it lies over.
 *
 * @param documents - With nothing opened yet
 * @param canvasId - The object to open
 * @param embeddedRegistries - The registries the opened document is edited with
 *   (deriveEmbeddedCanvasRegistries)
 * @param readEmbeddedState - Gives the document mapped, as its frame has drawn it
 * @returns `documents` itself when the id names no `canvas` object
 */
export const openEmbeddedCanvas = (
	documents: CanvasDocumentsState,
	canvasId: string,
	embeddedRegistries: CanvasRegistries,
	readEmbeddedState: EmbeddedCanvasStateReader,
): CanvasDocumentsState => {
	const embeddedCanvas = documents.main.objects[canvasId];
	if (!isEmbeddedCanvasState(embeddedCanvas)) {
		return documents;
	}
	const main = settleBehindOpenedCanvas(documents.main);
	const initialState = createControllerStateFrom(
		readEmbeddedState(embeddedCanvas.doc),
		embeddedCanvas.doc,
		main.scrollLimit.hostConfig ?? undefined,
	);
	const openKey = documents.openCount + 1;
	return {
		main,
		opened: {
			canvasId,
			openKey,
			committed: initialState.history.present,
			state: shareAcrossDocuments(main, {
				...initialState,
				isOpenedCanvas: true,
				viewport: calcOpeningViewport(
					embeddedCanvas.doc.view,
					initialState.objects,
					main.viewport,
					embeddedRegistries,
				),
				history: main.history,
			}),
		},
		openCount: openKey,
		awaitedHostHistoryCount: 0,
	};
};
