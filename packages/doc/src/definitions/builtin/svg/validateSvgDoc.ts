import { isString } from "@jiscribe/basic-validators";

import { SvgFeatures } from "../../../model/objects/primitives/svg/SvgDoc";
import type { ObjectDocValidator } from "../../../plugin/ObjectDocValidator";
import { createFrameDocValidator } from "../../createFrameDocValidator";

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
