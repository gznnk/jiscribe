import type { CanvasDoc } from "@jiscribe/doc";

import type { EmbeddedCanvasStateReader } from "./CanvasDocumentsTypes";
import type { ObjectState } from "../../states/objects/base/ObjectState";
import { isEmbeddedCanvasState } from "../../states/objects/primitives/canvas/EmbeddedCanvasState";

/**
 * The document a `canvas` object holds, reached through the canvases around it.
 *
 * @param mainObjects - The objects of the main document
 * @param canvasIds - The canvas objects one in another, the main document's first
 * @param readEmbeddedState - Gives the document of a canvas on the way mapped
 * @returns The very object the last canvas holds; null when one of the ids names no
 *   `canvas` object in the document it is looked up in, and for no ids at all
 */
export const readDocAtPath = (
	mainObjects: Record<string, ObjectState>,
	canvasIds: readonly string[],
	readEmbeddedState: EmbeddedCanvasStateReader,
): CanvasDoc | null => {
	let doc: CanvasDoc | null = null;
	for (const canvasId of canvasIds) {
		const objects: Record<string, ObjectState> =
			doc === null ? mainObjects : readEmbeddedState(doc).objects;
		const embeddedCanvas = objects[canvasId];
		if (!isEmbeddedCanvasState(embeddedCanvas)) {
			return null;
		}
		doc = embeddedCanvas.doc;
	}
	return doc;
};
