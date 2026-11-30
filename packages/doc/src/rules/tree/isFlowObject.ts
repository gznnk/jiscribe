import { readChildrenKind } from "./readChildrenKind";
import type { ObjectDoc } from "../../model/objects/base/ObjectDoc";
import type { DocDefinitions } from "../../plugin/DocDefinitions";

/** Whether the object is a flow (`features.children: "flow"`). */
export const isFlowObject = (
	object: ObjectDoc,
	definitions: DocDefinitions,
): boolean => readChildrenKind(object, definitions) === "flow";
