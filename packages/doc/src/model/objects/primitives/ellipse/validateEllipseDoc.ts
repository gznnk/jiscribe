import { EllipseFeatures } from "./EllipseDoc";
import { createFrameDocValidator } from "../../validators/createFrameDocValidator";
import type { ObjectDocValidator } from "../../validators/ObjectDocValidator";

/** Validates an EllipseDoc (Frame-family shared logic generated from features). */
export const validateEllipseDoc: ObjectDocValidator =
	createFrameDocValidator(EllipseFeatures);
