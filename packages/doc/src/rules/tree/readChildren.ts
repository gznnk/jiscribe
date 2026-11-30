import { readChildrenKind } from "./readChildrenKind";
import type { ObjectDoc } from "../../model/objects/base/ObjectDoc";
import type { ObjectRecord } from "../../model/objects/base/ObjectRecord";
import type { DocDefinitions } from "../../plugin/DocDefinitions";

/**
 * The children of a parent (a type declaring `features.children`: group, flow), or
 * `[]` for any other object. Only a parent's are walked: an object of a type the
 * definitions do not know is held as it is (`OpaqueObjectDoc`), so a `children` array it
 * may carry is part of what it holds rather than objects of the doc — and a flow is such an
 * object to definitions that do not register it.
 */
export const readChildren = (
	object: ObjectDoc,
	definitions: DocDefinitions,
): ObjectRecord[] => {
	const children = (object as ObjectRecord).children;
	return readChildrenKind(object, definitions) !== undefined &&
		Array.isArray(children)
		? (children as ObjectRecord[])
		: [];
};
