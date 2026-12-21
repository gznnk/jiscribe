import type { CanvasDoc } from "@jiscribe/doc";
import type { Rect } from "@jiscribe/geometry";
import { createContext, useContext } from "react";

import type { CanvasState } from "../../states/canvas/CanvasState";

/** What a nested canvas draws, worked out from its document by the surrounding `<Canvas>`. */
export type NestedCanvasContent = Pick<CanvasState, "objects" | "rootIds"> & {
	/**
	 * The box the frame shows, in the nested document's own space: the content's
	 * drawn extent (connector routes and outside captions included) grown by the
	 * document's `view.padding`, a side left out being 0. Null when nothing in the
	 * document has an extent.
	 */
	paddedContentBox: Rect | null;
};

/**
 * Works out a nested document's content as the surrounding `<Canvas>` maps it.
 *
 * @param doc - The nested canvas's `doc`, as the state carries it
 * @returns The same object for the same `doc` while the text measurement stands,
 *   so a memo keyed on it holds; a new one once fonts land and the measurement moves on
 */
export type NestedCanvasContentReader = (doc: CanvasDoc) => NestedCanvasContent;

/**
 * Rendering-layer context carrying the surrounding `<Canvas>`'s
 * NestedCanvasContentReader: mapping a document takes the canvas's own object
 * types and measuring registries, which live in the controller layer.
 *
 * The default null means no canvas is around (tests, a component drawn on its
 * own); a nested canvas then draws its frame and background only.
 */
export const NestedCanvasContentReaderContext =
	createContext<NestedCanvasContentReader | null>(null);

/**
 * Reads the surrounding `<Canvas>`'s reader. Its identity is fixed for the
 * canvas's lifetime.
 *
 * @returns The reader, or null outside a `<Canvas>`
 */
export function useNestedCanvasContentReader(): NestedCanvasContentReader | null {
	return useContext(NestedCanvasContentReaderContext);
}
