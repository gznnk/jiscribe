import { RectFeatures } from "../../../model/objects/primitives/rect/RectDoc";
import type { ObjectDocValidator } from "../../../plugin/ObjectDocValidator";
import { createFrameDocValidator } from "../../createFrameDocValidator";

/**
 * Validates a RectDoc (Frame-family shared logic generated from features). Its
 * `height` is optional, a `"body"` rect being sized from its text
 * (supportsAutoHeight).
 */
export const validateRectDoc: ObjectDocValidator =
	createFrameDocValidator(RectFeatures);
