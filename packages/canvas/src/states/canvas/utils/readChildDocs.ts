import type { ObjectDoc } from "@jiscribe/doc/model/objects/base/ObjectDoc";
import type { ObjectType } from "@jiscribe/doc/model/objects/types/ObjectType";

/**
 * The children of a document node whose type holds them, or `[]` for any other:
 * the canvas's counterpart of `readChildren`, asking the declaration through the
 * canvas's mapper registry instead of the doc definitions.
 *
 * @param objectDoc - A node of a document the parser accepted, which has checked
 *   that a parent's `children` is an array
 * @param isParentType - Whether a type holds children (holdsChildren on its
 *   declaration); false for a type the canvas does not map, so an opaque
 *   object's `children` are never read
 * @returns The node's own `children` array, not a copy
 */
export const readChildDocs = (
	objectDoc: ObjectDoc,
	isParentType: (type: ObjectType) => boolean,
): ObjectDoc[] =>
	isParentType(objectDoc.type)
		? (objectDoc as ObjectDoc & { children: ObjectDoc[] }).children
		: [];
