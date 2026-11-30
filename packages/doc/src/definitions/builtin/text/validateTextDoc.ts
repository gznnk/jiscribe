import { TextFeatures } from "../../../model/objects/primitives/text/TextDoc";
import { GEOMETRY_SIZE_MIN } from "../../../model/objects/types/GeometryType";
import { isTextLayout } from "../../../model/objects/types/text/TextLayout";
import type { ObjectDocValidator } from "../../../plugin/ObjectDocValidator";
import { validateRequiredNumber } from "../../../validators/fields/validateNumberFields";
import { createFrameDocValidator } from "../../createFrameDocValidator";

/**
 * Validates the layout mode and the width that goes with it. The block layout is
 * the one that stores a width, and it cannot do without one: the wrapping — and
 * with it the measured height — has nothing to happen in. The label layout
 * measures its own box, so a width on it is refused rather than carried: nothing
 * reads it, and a number left sitting there would silently become the wrap
 * width the day the layout is switched.
 */
const validateTextLayoutFields: ObjectDocValidator = (o, path) => {
	if (o.textLayout !== undefined && !isTextLayout(o.textLayout)) {
		return [
			{
				path: `${path}.textLayout`,
				message: "must be one of: label, block",
				severity: "error",
			},
		];
	}
	if (o.textLayout !== "block") {
		if (o.width !== undefined) {
			return [
				{
					path: `${path}.width`,
					message:
						'is stored by textLayout "block" alone; set that layout with it, or drop the width',
					severity: "error",
				},
			];
		}
		return [];
	}
	if (o.width === undefined) {
		return [
			{
				path: `${path}.width`,
				message: 'is required when textLayout is "block"',
				severity: "error",
			},
		];
	}
	return validateRequiredNumber(o, path, "width", GEOMETRY_SIZE_MIN);
};

/** Validates a TextDoc (Frame-family shared logic generated from features; `point` checks x / y only). */
export const validateTextDoc: ObjectDocValidator = createFrameDocValidator(
	TextFeatures,
	validateTextLayoutFields,
);
