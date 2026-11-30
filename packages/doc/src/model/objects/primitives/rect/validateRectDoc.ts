import { RectFeatures } from "./RectDoc";
import { createFrameDocValidator } from "../../validators/createFrameDocValidator";
import type { ObjectDocValidator } from "../../validators/ObjectDocValidator";

/**
 * Validates a RectDoc (Frame-family shared logic generated from features). Its
 * `height` is optional, a `"body"` rect being sized from its text
 * (supportsAutoHeight).
 */
export const validateRectDoc: ObjectDocValidator =
	createFrameDocValidator(RectFeatures);
