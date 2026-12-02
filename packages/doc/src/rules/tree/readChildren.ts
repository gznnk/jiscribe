import { holdsChildren } from "./holdsChildren";
import type { ObjectDoc } from "../../model/objects/base/ObjectDoc";
import type { ObjectRecord } from "../../model/objects/base/ObjectRecord";
import type { DocDefinitions } from "../../plugin/DocDefinitions";

/**
 * The children of an object whose type declares them (ObjectFeatures.children), or
 * `[]` for any other. An object of a type `definitions` does not know has no
 * declaration and so reads as `[]`: it is held as it is (`OpaqueObjectDoc`), and a
 * `children` array it may carry is part of what it holds rather than objects of the
 * doc.
 *
 * @param object - The object to read; any type, an opaque one included
 * @param definitions - The type table the document is read against, which says whether
 *   `object`'s type holds children
 * @returns The object's own `children` array, not a copy, so splicing it edits the doc;
 *   `[]` when the type does not declare children or `children` is not an array
 */
export const readChildren = (
	object: ObjectDoc,
	definitions: DocDefinitions,
): ObjectRecord[] => {
	const children = (object as ObjectRecord).children;
	return holdsChildren(definitions.get(object.type)?.features) &&
		Array.isArray(children)
		? (children as ObjectRecord[])
		: [];
};
