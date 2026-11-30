import type { ObjectDoc } from "../../model/objects/base/ObjectDoc";
import type { ChildrenKind } from "../../model/objects/types/ObjectFeatures";
import type { DocDefinitions } from "../../plugin/DocDefinitions";

/**
 * The `features.children` an object's type declares, or undefined for a type holding
 * no objects and for one the definitions do not know.
 */
export const readChildrenKind = (
	object: ObjectDoc,
	definitions: DocDefinitions,
): ChildrenKind | undefined => definitions.get(object.type)?.features.children;
