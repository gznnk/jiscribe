import { NestedCanvasFeatures } from "../../../model/objects/primitives/NestedCanvasDoc";
import type { ObjectDocValidator } from "../../../plugin/ObjectDocValidator";
import { createFrameDocValidator } from "../../createFrameDocValidator";

/**
 * Validates a nested canvas's frame (generated from features). Its `doc` is not
 * checked here: a validator gets no registry to check a document's objects
 * against, so the parser's structure stage checks it as a document of its own
 * (checkStructure).
 */
export const validateNestedCanvasDoc: ObjectDocValidator =
	createFrameDocValidator(NestedCanvasFeatures);
