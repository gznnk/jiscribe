import type { CanvasDoc, ObjectDoc } from "@jiscribe/doc";
import { readChildren, readEmbeddedDoc } from "@jiscribe/doc";
import { standardObjectDocDefinitions } from "@jiscribe/standard-shapes/doc";

/**
 * The whole document's objects, group children included, in drawing order: each
 * object followed straight away by what it holds. Only an object whose type holds
 * children is walked into (readChildren): what an object of an unknown type holds
 * is kept unread (`OpaqueObjectDoc`), so it is not checked either. A canvas
 * object's embedded document is not walked into (flattenFileObjects). Package-internal.
 *
 * @param objects - The document's `root`, or a parent's `children`
 */
export const flattenObjects = (objects: readonly ObjectDoc[]): ObjectDoc[] =>
	objects.flatMap((object) => {
		const children = readChildren(object, standardObjectDocDefinitions);
		return children.length === 0
			? [object]
			: [object, ...flattenObjects(children)];
	});

/** One object of a file, with the document holding it. */
export type PlacedObject = {
	object: ObjectDoc;
	/** Id of the canvas object whose embedded document holds it; undefined in the file's own document. */
	canvasId: string | undefined;
};

/**
 * Every object of the file, in every document of it (readFileDocuments), in
 * drawing order: as flattenObjects, with a canvas object's embedded objects
 * straight after the canvas object, which draws them inside its frame.
 * Package-internal.
 *
 * @param doc - The file's own document
 */
export const flattenFileObjects = (doc: CanvasDoc): PlacedObject[] => {
	const visit = (
		objects: readonly ObjectDoc[],
		canvasId: string | undefined,
	): PlacedObject[] =>
		objects.flatMap((object) => {
			const embeddedDoc = readEmbeddedDoc(object, standardObjectDocDefinitions);
			return [
				{ object, canvasId },
				...(embeddedDoc === null ? [] : visit(embeddedDoc.root, object.id)),
				...visit(readChildren(object, standardObjectDocDefinitions), canvasId),
			];
		});
	return visit(doc.root, undefined);
};
