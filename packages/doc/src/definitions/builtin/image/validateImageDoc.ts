import { isString } from "@jiscribe/basic-validators";

import { ImageFeatures } from "../../../model/objects/primitives/image/ImageDoc";
import type { ObjectDocValidator } from "../../../plugin/ObjectDocValidator";
import { createFrameDocValidator } from "../../createFrameDocValidator";

/**
 * Validates the Image-specific field src (required non-empty string).
 *
 * Beyond being a name at all, the path rule belongs to whoever resolves the
 * file (`splitDocRelativePath`), so a document naming a file that is missing or
 * outside the directory still parses and draws as a placeholder.
 */
const validateImageSrc: ObjectDocValidator = (o, path) => {
	if (!isString(o.src)) {
		return [
			{ path: `${path}.src`, message: "must be a string", severity: "error" },
		];
	}
	if (o.src === "") {
		return [
			{ path: `${path}.src`, message: "must name a file", severity: "error" },
		];
	}
	return [];
};

/** Validates an ImageDoc (shared Frame validation + src, generated from features). */
export const validateImageDoc: ObjectDocValidator = createFrameDocValidator(
	ImageFeatures,
	validateImageSrc,
);
