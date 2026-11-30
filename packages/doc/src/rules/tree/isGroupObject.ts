import { readChildrenKind } from "./readChildrenKind";
import type { ObjectDoc } from "../../model/objects/base/ObjectDoc";
import type { DocDefinitions } from "../../plugin/DocDefinitions";

/** Whether the object is a group (`features.children: "free"`). */
export const isGroupObject = (
	object: ObjectDoc,
	definitions: DocDefinitions,
): boolean => readChildrenKind(object, definitions) === "free";
