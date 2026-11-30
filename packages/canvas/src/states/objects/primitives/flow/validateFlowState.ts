import { isNumber, isObject } from "@jiscribe/basic-validators";

import type { ObjectStateValidator } from "../../../registry/ObjectStateValidatorRegistry";
import {
	hasValidIdAndType,
	isValidChildIds,
	isValidFillStyleState,
	isValidFrameState,
	isValidTransformState,
	type StateRecord,
} from "../../utils/validateStateUtils";

/** An optional spacing field: absent, or a number of at least 0. */
const isValidSpacing = (value: unknown): boolean =>
	value === undefined || (isNumber(value) && value >= 0);

/**
 * Validates a FlowState (frame, the identity transform it carries, fill,
 * spacing and childIds). Where it may sit and what it may hold are the
 * clipboard's to check across the objects (isClipboardData).
 */
export const isValidFlowState: ObjectStateValidator = (value) => {
	if (!isObject(value)) {
		return false;
	}
	const o = value as StateRecord;
	return (
		hasValidIdAndType(o, "flow") &&
		isValidFrameState(o) &&
		isValidTransformState(o) &&
		o.rotation === 0 &&
		o.scaleX === 1 &&
		o.scaleY === 1 &&
		isValidFillStyleState(o) &&
		isValidSpacing(o.padding) &&
		isValidSpacing(o.gap) &&
		isValidChildIds(o)
	);
};
