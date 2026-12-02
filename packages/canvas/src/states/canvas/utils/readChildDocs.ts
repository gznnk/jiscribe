import type { ObjectDoc } from "@jiscribe/doc/model/objects/base/ObjectDoc";
import type { ObjectType } from "@jiscribe/doc/model/objects/types/ObjectType";

/** What every node not holding children reads as, shared so a leaf allocates nothing. */
const NO_CHILD_DOCS: readonly ObjectDoc[] = Object.freeze([]);

/**
 * The children of a document node whose type holds them, or `[]` for any other:
 * the canvas's counterpart of `readChildren`, asking the declaration through the
 * canvas's mapper registry instead of the doc definitions.
 *
 * @param objectDoc - A node of a document the parser accepted, which has checked
 *   that a parent's `children` is an array
 * @param isParentType - Whether a type holds children (holdsChildren on its
 *   declaration); false for a type the canvas does not map, so an opaque
 *   object's `children` are never read. Asked only of a node carrying a
 *   `children` array
 * @returns The node's own `children` array, not a copy; for any other node one
 *   shared frozen empty array
 */
export const readChildDocs = (
	objectDoc: ObjectDoc,
	isParentType: (type: ObjectType) => boolean,
): readonly ObjectDoc[] => {
	const children = (objectDoc as ObjectDoc & { children?: unknown }).children;
	return Array.isArray(children) && isParentType(objectDoc.type)
		? (children as ObjectDoc[])
		: NO_CHILD_DOCS;
};
