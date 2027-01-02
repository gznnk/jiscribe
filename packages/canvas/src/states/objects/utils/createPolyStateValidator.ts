import { isObject } from "@jiscribe/basic-validators";
import type { ObjectFeatures } from "@jiscribe/doc";
import { readTransformFeatures } from "@jiscribe/doc";

import {
	hasValidIdAndType,
	isValidArrowFields,
	isValidFillStyleState,
	isValidPolyState,
	isValidRadiusStyleState,
	isValidStrokeStyleState,
	isValidTextStyleState,
	isValidDeclaredTransformState,
	type StateRecord,
} from "./validateStateUtils";
import type { ObjectStateValidator } from "../../registry/ObjectStateValidatorRegistry";

/**
 * Builds a state validator for objects held as points (geometry: "poly" or
 * "route") from its
 * features — the Poly counterpart to `createFrameStateValidator`, and the
 * validator-side counterpart to `createPolyMapper`: the mapper passes every
 * style group enabled in `features` through, so deriving the validator from the
 * same descriptor keeps a feature added later from flowing through the mapper
 * while silently skipping state validation.
 *
 * Validates id/type, the points array (handles allowed for "poly" alone), and transform/stroke/fill/text/radius/arrow
 * according to the features. Shape-specific extra validation (a connector's
 * endpoints / label / routing) is passed via `isExtraValid`.
 *
 * Since it is a boolean type-guard approach, each check short-circuits with &&.
 *
 * @param features - Feature descriptor of the type being validated; its `geometry`
 *   must be "poly" or "route"
 * @param minPoints - Minimum length of `points`. Pass the constant the type
 *   declares beside its features (POLYGON_MIN_POINTS / POLYLINE_MIN_POINTS),
 *   which its Doc-side validator reads as well; a connector passes 0, its points
 *   being waypoints between endpoints the EndpointRefs hold
 * @param isExtraValid - Shape-specific checks beyond the feature groups
 */
export const createPolyStateValidator = (
	features: ObjectFeatures & { geometry: "poly" | "route" },
	minPoints: number,
	isExtraValid?: (o: StateRecord) => boolean,
): ObjectStateValidator => {
	const transformFeatures = readTransformFeatures(features);
	return (value) => {
		if (!isObject(value)) {
			return false;
		}
		const o = value as StateRecord;
		return (
			hasValidIdAndType(o, features.type) &&
			isValidPolyState(o, minPoints, features.geometry === "poly") &&
			isValidDeclaredTransformState(o, transformFeatures) &&
			(!features.stroke || isValidStrokeStyleState(o)) &&
			(!features.fill || isValidFillStyleState(o)) &&
			(features.text === undefined ||
				isValidTextStyleState(o, features.text)) &&
			(!features.radius || isValidRadiusStyleState(o)) &&
			(!features.arrow || isValidArrowFields(o)) &&
			(isExtraValid === undefined || isExtraValid(o))
		);
	};
};
