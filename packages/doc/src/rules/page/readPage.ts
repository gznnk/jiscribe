import type { CanvasDoc } from "../../model/canvas/CanvasDoc";
import type { PageDoc } from "../../model/objects/primitives/PageDoc";
import { PageFeatures } from "../../model/objects/primitives/PageDoc";

/**
 * The page a page document consists of, or null for a document that is a drawing.
 * The one question that tells the two apart: the file holds no mode of its own.
 *
 * @param doc - A document the parser accepted; one holding a page beside other
 *   entries is refused there, and reads as a drawing here
 * @returns The one entry of `root` when it is a page, not a copy, so editing it
 *   edits the document; null for any other root, an empty one included
 */
export const readPage = (doc: CanvasDoc): PageDoc | null => {
	const { root } = doc;
	return root.length === 1 && root[0].type === PageFeatures.type
		? (root[0] as PageDoc)
		: null;
};
