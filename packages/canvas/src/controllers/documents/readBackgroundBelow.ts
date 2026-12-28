import type { EmbeddedCanvasStateReader } from "./CanvasDocumentsTypes";
import { readDocAtPath } from "./readDocAtPath";
import type { CanvasState } from "../../states/canvas/CanvasState";

/**
 * What an opened canvas is laid on, as its frame is: the background of the nearest
 * document around it that has one. The nearest alone: where that one is see-through
 * and lies on yet another, the frame shows a blend of them all and the opened screen
 * does not.
 *
 * @param main - The main document, the last one asked
 * @param canvasIds - The canvas objects opened one in another, the one on screen last
 * @param readEmbeddedState - Gives the document of a canvas on the way mapped
 * @returns undefined when none of them has a background, which leaves the theme's
 */
export const readBackgroundBelow = (
	main: CanvasState,
	canvasIds: readonly string[],
	readEmbeddedState: EmbeddedCanvasStateReader,
): string | undefined => {
	for (let depth = canvasIds.length - 1; depth > 0; depth--) {
		const doc = readDocAtPath(
			main.objects,
			canvasIds.slice(0, depth),
			readEmbeddedState,
		);
		if (doc?.background !== undefined) {
			return doc.background;
		}
	}
	return main.background;
};
