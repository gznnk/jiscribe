import type { ObjectFeatures } from "../model/objects/types/ObjectFeatures";
import {
	hasLabelFill,
	isCaptionText,
} from "../model/objects/types/text/TextType";
import type { ObjectDocValidator } from "../plugin/ObjectDocValidator";
import { supportsAutoHeight } from "../rules/text/block/supportsAutoHeight";
import { validateGeometryFields } from "../validators/fieldGroups/validateGeometryFields";
import {
	validateArrowFields,
	validateFillStyleFields,
	validateRadiusStyleFields,
	validateStrokeStyleFields,
} from "../validators/fieldGroups/validateStyleFields";
import {
	validateCaptionTextStyleFields,
	validateLabelTextFields,
	validateSourceTextStyleFields,
	validateTextStyleFields,
} from "../validators/fieldGroups/validateTextFields";
import { validateTransformFields } from "../validators/fieldGroups/validateTransformFields";

/**
 * Builds a doc validator for Frame-based objects (geometry: "rect" | "ellipse"
 * | "point") from features. Composes geometry / transform / stroke / fill / text / radius
 * / arrow according to features, and shape-specific extra checks (such as svg's svgText)
 * are passed via `extra`.
 *
 * Knowledge of which fields to validate lives in the `validate*Fields` helpers in
 * `validators/fieldGroups/`; this function is only responsible for calling the right
 * ones per features.
 * Which field *names* the type may hold is not decided here at all — that is the
 * registry's answer, read off the type's definition
 * (`ObjectDocValidatorRegistry.register`), so a validator never carries an
 * allow-list of its own.
 *
 * @param features - Geometry kind and capability flags; decides which builders run,
 *   and whether a `geometry: "rect"` doc may leave `height` out (supportsAutoHeight)
 * @param extra - Shape-specific checks, run after the ones features imply
 */
export const createFrameDocValidator = (
	features: ObjectFeatures,
	extra?: ObjectDocValidator,
): ObjectDocValidator => {
	const autoHeight = supportsAutoHeight(features);
	return (o, path) => [
		...validateGeometryFields(o, path, features.geometry, autoHeight),
		...(features.transform ? validateTransformFields(o, path) : []),
		...(features.stroke ? validateStrokeStyleFields(o, path) : []),
		...(features.fill ? validateFillStyleFields(o, path) : []),
		// "slots" types carry no root text group at all; their closed slot set is
		// theirs to validate, and `extra` is where they do it.
		...(features.text === "body" ? validateTextStyleFields(o, path) : []),
		...(features.text === "source"
			? validateSourceTextStyleFields(o, path)
			: []),
		...(isCaptionText(features.text)
			? validateCaptionTextStyleFields(o, path)
			: []),
		...(hasLabelFill(features.text) ? validateLabelTextFields(o, path) : []),
		...(features.radius ? validateRadiusStyleFields(o, path) : []),
		// The mappers pass the arrow group through for any type declaring it
		// (collectStyleKeys), so it must be validated here too — an unchecked
		// startArrow would be persisted and fail only on the next open.
		...(features.arrow ? validateArrowFields(o, path) : []),
		...(extra ? extra(o, path) : []),
	];
};
