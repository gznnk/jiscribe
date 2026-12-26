import { holdsEmbeddedDoc } from "./holdsEmbeddedDoc";
import type { CanvasDoc } from "../../model/canvas/CanvasDoc";
import type { ObjectDoc } from "../../model/objects/base/ObjectDoc";
import type { ObjectRecord } from "../../model/objects/base/ObjectRecord";
import type { DocDefinitions } from "../../plugin/DocDefinitions";

/**
 * The embedded document of an object whose type declares one
 * (ObjectFeatures.embeddedDoc), or null for any other. An object of a type
 * `definitions` does not know reads as null: a `doc` it carries is part of what
 * an opaque object holds.
 *
 * @param object - The object to read; any type, an opaque one included
 * @param definitions - The type table the document is read against, which says whether
 *   `object`'s type holds an embedded document
 * @returns The object's own `doc`, not a copy, so editing it edits the file; null
 *   when the type does not declare one or `doc` is not an object. Its contents are
 *   not checked: a document that passed the parser holds a valid one
 */
export const readEmbeddedDoc = (
	object: ObjectDoc,
	definitions: DocDefinitions,
): CanvasDoc | null => {
	const embeddedDoc = (object as ObjectRecord).doc;
	return typeof embeddedDoc === "object" &&
		embeddedDoc !== null &&
		!Array.isArray(embeddedDoc) &&
		holdsEmbeddedDoc(definitions.get(object.type)?.features)
		? (embeddedDoc as CanvasDoc)
		: null;
};
