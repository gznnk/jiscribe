import {
	isArray,
	isNumber,
	isObject,
	isString,
} from "@jiscribe/basic-validators";
import {
	FIGURE_MIN_HEIGHT,
	FigureFeatures,
} from "@jiscribe/doc/model/objects/primitives/FigureDoc";
import { readTransformFeatures } from "@jiscribe/doc/model/objects/types/TransformFeatures";

import type { ObjectStateValidator } from "../../../registry/ObjectStateValidatorRegistry";
import {
	hasValidIdAndType,
	isValidDeclaredTransformState,
	isValidFillStyleState,
	isValidFrameState,
	isValidStrokeStyleState,
	type StateRecord,
} from "../../utils/validateStateUtils";

/** The flags FigureFeatures declares, read once. */
const FIGURE_TRANSFORM_FEATURES = readTransformFeatures(FigureFeatures);

/**
 * Validates a FigureState: its frame, the transform fields its declaration carries
 * (none, a figure being resized but never turned), its stroke and fill, a height of
 * at least FIGURE_MIN_HEIGHT and a `minHeight` of exactly that (as the mapper writes
 * it), a width greater than 0, and its `childIds`, which may be empty. Where it may
 * sit is not checked here: one pasted anywhere but in a flow is dissolved once it
 * lands (groupStructureSettleStep).
 */
export const isValidFigureState: ObjectStateValidator = (value) => {
	if (!isObject(value)) {
		return false;
	}
	const o = value as StateRecord;
	return (
		hasValidIdAndType(o, FigureFeatures.type) &&
		isValidFrameState(o) &&
		o.minWidth === undefined &&
		o.minHeight === FIGURE_MIN_HEIGHT &&
		isValidDeclaredTransformState(o, FIGURE_TRANSFORM_FEATURES) &&
		isValidStrokeStyleState(o) &&
		isValidFillStyleState(o) &&
		isNumber(o.width) &&
		o.width > 0 &&
		isNumber(o.height) &&
		o.height >= FIGURE_MIN_HEIGHT &&
		isArray(o.childIds) &&
		o.childIds.every(isString)
	);
};
