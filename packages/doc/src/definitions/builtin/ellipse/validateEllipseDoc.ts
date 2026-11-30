import { EllipseFeatures } from "../../../model/objects/primitives/ellipse/EllipseDoc";
import type { ObjectDocValidator } from "../../../plugin/ObjectDocValidator";
import { createFrameDocValidator } from "../../createFrameDocValidator";

/** Validates an EllipseDoc (Frame-family shared logic generated from features). */
export const validateEllipseDoc: ObjectDocValidator =
	createFrameDocValidator(EllipseFeatures);
