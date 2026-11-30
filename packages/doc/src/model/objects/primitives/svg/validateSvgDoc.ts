import { isString } from "@jiscribe/basic-validators";

import { SvgFeatures } from "./SvgDoc";
import { createFrameDocValidator } from "../../validators/createFrameDocValidator";
import type { ObjectDocValidator } from "../../validators/ObjectDocValidator";

/** Validates the Svg-specific field svgText (required string). */
const validateSvgText: ObjectDocValidator = (o, path) =>
	isString(o.svgText)
		? []
		: [
				{
					path: `${path}.svgText`,
					message: "must be a string",
					severity: "error",
				},
			];

/** Validates an SvgDoc (shared Frame validation + svgText, generated from features). */
export const validateSvgDoc: ObjectDocValidator = createFrameDocValidator(
	SvgFeatures,
	validateSvgText,
);
