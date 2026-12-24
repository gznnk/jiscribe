import { calcOpeningViewport } from "./calcOpeningViewport";
import type {
	CanvasFileState,
	NestedCanvasStateReader,
} from "./CanvasFileTypes";
import { shareAcrossDocuments } from "./shareAcrossDocuments";
import { isNestedCanvasState } from "../../states/objects/primitives/canvas/NestedCanvasState";
import type { CanvasControllerState } from "../CanvasTypes";
import { createControllerStateFrom } from "../reducer/createInitialControllerState";
import type { CanvasRegistries } from "../registries/CanvasRegistries";
import { closeStencilPopups } from "../utils/uiState/closeStencilPopups";
import { NORMAL_MODE } from "../utils/uiState/normalMode";

/**
 * The file's own document as it waits under an opened one: an armed drawing tool,
 * an open picker and a coasting view are put away, so that none of them is there on
 * coming back.
 */
const settleBehindOpenedCanvas = (
	outer: CanvasControllerState,
): CanvasControllerState => ({
	...outer,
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
 * (calcOpeningViewport) on a screen of the outer one's size, which it lies over.
 *
 * @param file - With nothing opened yet
 * @param frameId - The object to open
 * @param nestedRegistries - The registries the opened document is edited with
 *   (deriveNestedCanvasRegistries)
 * @param readNestedState - Gives the document mapped, as its frame has drawn it
 * @returns `file` itself when the id names no `canvas` object
 */
export const openNestedCanvas = (
	file: CanvasFileState,
	frameId: string,
	nestedRegistries: CanvasRegistries,
	readNestedState: NestedCanvasStateReader,
): CanvasFileState => {
	const frame = file.outer.objects[frameId];
	if (!isNestedCanvasState(frame)) {
		return file;
	}
	const outer = settleBehindOpenedCanvas(file.outer);
	const initialState = createControllerStateFrom(
		readNestedState(frame.doc),
		frame.doc,
		outer.scrollLimit.hostConfig ?? undefined,
	);
	const openKey = file.openCount + 1;
	return {
		outer,
		opened: {
			frameId,
			openKey,
			committed: initialState.history.present,
			state: shareAcrossDocuments(outer, {
				...initialState,
				isNestedCanvas: true,
				viewport: calcOpeningViewport(
					frame.doc.view,
					initialState.objects,
					outer.viewport,
					nestedRegistries,
				),
				history: outer.history,
			}),
		},
		openCount: openKey,
		awaitedHostHistoryCount: 0,
	};
};
