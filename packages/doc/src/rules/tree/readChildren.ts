import type { ObjectDoc } from "../../model/objects/base/ObjectDoc";
import type { ObjectRecord } from "../../model/objects/base/ObjectRecord";
import { GroupFeatures } from "../../model/objects/primitives/group/GroupDoc";

/**
 * The children of a group, or `[]` for any other object. Only a group's are walked: an
 * object of a type the definitions do not know is held as it is (`OpaqueObjectDoc`), so a
 * `children` array it may carry is part of what it holds rather than objects of the doc.
 */
export const readChildren = (object: ObjectDoc): ObjectRecord[] => {
	const children = (object as ObjectRecord).children;
	return object.type === GroupFeatures.type && Array.isArray(children)
		? (children as ObjectRecord[])
		: [];
};
