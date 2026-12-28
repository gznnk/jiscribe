import type { CanvasDoc } from "@jiscribe/doc";

import type {
	EmbeddedCanvasStateReader,
	OpenedCanvas,
	OpenedCanvasStep,
} from "./CanvasDocumentsTypes";
import { shareAcrossDocuments } from "./shareAcrossDocuments";
import type { Viewport } from "../../rendering/Viewport";
import type { CanvasControllerState } from "../CanvasTypes";
import { createControllerStateFrom } from "../reducer/createInitialControllerState";

/**
 * The state of a canvas object's document as it comes on screen, nothing selected and
 * nothing under way in it.
 *
 * @param main - The main document, for what the two share and the history
 * @param path - The canvas objects opened one in another, this one last
 * @param openKey - Tells this opening from any other
 * @param doc - The document the last canvas of `path` holds
 * @param calcViewport - Where it is looked at from, given its objects
 * @param readEmbeddedState - Gives `doc` mapped, as its frame has drawn it
 */
export const createOpenedCanvas = (
	main: CanvasControllerState,
	path: readonly OpenedCanvasStep[],
	openKey: number,
	doc: CanvasDoc,
	calcViewport: (objects: CanvasControllerState["objects"]) => Viewport,
	readEmbeddedState: EmbeddedCanvasStateReader,
): OpenedCanvas => {
	const initialState = createControllerStateFrom(
		readEmbeddedState(doc),
		doc,
		main.scrollLimit.hostConfig ?? undefined,
	);
	return {
		path,
		openKey,
		committed: initialState.history.present,
		state: shareAcrossDocuments(main, {
			...initialState,
			isOpenedCanvas: true,
			viewport: calcViewport(initialState.objects),
			history: main.history,
		}),
	};
};
