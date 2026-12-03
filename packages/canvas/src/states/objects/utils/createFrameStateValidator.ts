import { isObject } from "@jiscribe/basic-validators";
import type { ObjectFeatures } from "@jiscribe/doc/model/objects/types/ObjectFeatures";
import { hasLabelFill } from "@jiscribe/doc/model/objects/types/text/TextType";
import { readTransformMode } from "@jiscribe/doc/model/objects/types/TransformMode";

import {
	hasValidIdAndType,
	isValidArrowFields,
	isValidAutoHeightState,
	isValidFillStyleState,
	isValidFrameState,
	isValidLabelTextStyleState,
	isValidRadiusStyleState,
	isValidStrokeStyleState,
	isValidTextStyleState,
	isValidDeclaredTransformState,
	type StateRecord,
} from "./validateStateUtils";
import type { ObjectStateValidator } from "../../registry/ObjectStateValidatorRegistry";

/**
 * Builds a state validator for Frame-type objects (geometry: "rect" | "ellipse")
 * from its features. Validates id/type, Frame, transform (held at rotation 0 / scale 1 for a
 * `transform: "identity"` type, isValidDeclaredTransformState), and stroke/fill/text/radius/arrow
 * (and a `"label"` caption's own fields, hasLabelFill) according to the features. Shape-specific extra validation (e.g. svg's svgText)
 * is passed via `isExtraValid` (a boolean-returning predicate).
 *
 * Since it is a boolean type-guard approach, each check short-circuits with &&.
 */
export const createFrameStateValidator = (
	features: ObjectFeatures,
	isExtraValid?: (o: StateRecord) => boolean,
): ObjectStateValidator => {
	const transformMode = readTransformMode(features);
	return (value) => {
		if (!isObject(value)) {
			return false;
		}
		const o = value as StateRecord;
		return (
			hasValidIdAndType(o, features.type) &&
			isValidFrameState(o) &&
			isValidAutoHeightState(o, features.geometry) &&
			isValidDeclaredTransformState(o, transformMode) &&
			(!features.stroke || isValidStrokeStyleState(o)) &&
			(!features.fill || isValidFillStyleState(o)) &&
			(features.text === undefined ||
				isValidTextStyleState(o, features.text)) &&
			(!hasLabelFill(features.text) || isValidLabelTextStyleState(o)) &&
			(!features.radius || isValidRadiusStyleState(o)) &&
			// The mapper passes the arrow group through for any type declaring it
			// (collectStyleKeys); this is the clipboard boundary, so an unchecked
			// startArrow would reach the doc and fail only on the next open.
			(!features.arrow || isValidArrowFields(o)) &&
			(isExtraValid === undefined || isExtraValid(o))
		);
	};
};
