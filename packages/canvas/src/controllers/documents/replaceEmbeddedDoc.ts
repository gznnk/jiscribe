import {
	type CanvasDoc,
	type ObjectDoc,
	readChildren,
	readEmbeddedDoc,
} from "@jiscribe/doc";

import { EMBEDDED_DOC_TREE_DEFINITIONS } from "../utils/tree/embeddedDocTreeDefinitions";

/**
 * A document with another one in the frame of a `canvas` object of its own, at its
 * top or in a group. Everything not on the way to that object is shared with `doc`,
 * which is not written to.
 *
 * @param doc - The document the canvas object sits in, not one further in
 * @param canvasId - The canvas object
 * @param embeddedDoc - What it is to hold, taken by reference
 * @returns `doc` itself when the id names no `canvas` object of it
 */
export const replaceEmbeddedDoc = (
	doc: CanvasDoc,
	canvasId: string,
	embeddedDoc: CanvasDoc,
): CanvasDoc => {
	const replaceIn = (objects: readonly ObjectDoc[]): ObjectDoc[] | null => {
		for (const [index, object] of objects.entries()) {
			if (object.id === canvasId) {
				return readEmbeddedDoc(object, EMBEDDED_DOC_TREE_DEFINITIONS) === null
					? null
					: objects.with(index, { ...object, doc: embeddedDoc } as ObjectDoc);
			}
			const children = replaceIn(
				readChildren(object, EMBEDDED_DOC_TREE_DEFINITIONS),
			);
			if (children !== null) {
				return objects.with(index, { ...object, children } as ObjectDoc);
			}
		}
		return null;
	};
	const root = replaceIn(doc.root);
	return root === null ? doc : { ...doc, root };
};
