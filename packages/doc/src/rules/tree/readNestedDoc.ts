import { holdsNestedDoc } from "./holdsNestedDoc";
import type { CanvasDoc } from "../../model/canvas/CanvasDoc";
import type { ObjectDoc } from "../../model/objects/base/ObjectDoc";
import type { ObjectRecord } from "../../model/objects/base/ObjectRecord";
import type { DocDefinitions } from "../../plugin/DocDefinitions";

/**
 * The nested document of an object whose type declares one
 * (ObjectFeatures.nestedDoc), or null for any other. An object of a type
 * `definitions` does not know reads as null: a `doc` it carries is part of what
 * an opaque object holds.
 *
 * @param object - The object to read; any type, an opaque one included
 * @param definitions - The type table the document is read against, which says whether
 *   `object`'s type holds a nested document
 * @returns The object's own `doc`, not a copy, so editing it edits the file; null
 *   when the type does not declare one or `doc` is not an object. Its contents are
 *   not checked: a document that passed the parser holds a valid one
 */
export const readNestedDoc = (
	object: ObjectDoc,
	definitions: DocDefinitions,
): CanvasDoc | null => {
	const nestedDoc = (object as ObjectRecord).doc;
	return typeof nestedDoc === "object" &&
		nestedDoc !== null &&
		!Array.isArray(nestedDoc) &&
		holdsNestedDoc(definitions.get(object.type)?.features)
		? (nestedDoc as CanvasDoc)
		: null;
};
