import { GroupFeatures } from "../../../model/objects/primitives/group/GroupDoc";
import type { ObjectDocValidator } from "../../../plugin/ObjectDocValidator";
import { createFrameDocValidator } from "../../createFrameDocValidator";

/**
 * Validates a GroupDoc (generated from features: geometry "none" + transform).
 * Array validation and recursive processing of children is done in checkStructure.ts.
 *
 * Note: GroupDoc carries no frame (cx/cy/width/height) — the frame is derived
 * from the children on load (CanvasMapper → calculateGroupOrientedBounds),
 * where it is clamped to MIN_GROUP_DIMENSION. A `.jis` file therefore
 * cannot inject a zero-size group frame, so there is nothing to validate here.
 */
export const validateGroupDoc: ObjectDocValidator =
	createFrameDocValidator(GroupFeatures);
