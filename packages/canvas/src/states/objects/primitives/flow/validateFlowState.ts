import {
	isArray,
	isNumber,
	isObject,
	isString,
} from "@jiscribe/basic-validators";
import {
	calcFlowMinWidth,
	FlowFeatures,
} from "@jiscribe/doc/model/objects/primitives/FlowDoc";

import { readFlowMinWidth } from "./FlowMapper";
import type { ObjectStateValidator } from "../../../registry/ObjectStateValidatorRegistry";
import {
	hasValidIdAndType,
	isValidFillStyleState,
	isValidFrameState,
	isValidTransformState,
	type StateRecord,
} from "../../utils/validateStateUtils";

/** An optional spacing field: absent, or a number of at least 0. */
const isValidSpacing = (value: unknown): boolean =>
	value === undefined || (isNumber(value) && value >= 0);

/**
 * Validates a FlowState: its frame, the identity transform it carries, its fill,
 * its spacing, its width against the spacing as the document's validator holds
 * them (validateFlowDoc), the `minWidth` the mapper derives (readFlowMinWidth) and
 * its `childIds`, which may be empty (a group's may not, isValidChildIds). Where it
 * may sit and what it may hold are checked across the objects (isClipboardData).
 */
export const isValidFlowState: ObjectStateValidator = (value) => {
	if (!isObject(value)) {
		return false;
	}
	const o = value as StateRecord;
	return (
		hasValidIdAndType(o, FlowFeatures.type) &&
		isValidFrameState(o) &&
		isValidTransformState(o) &&
		o.rotation === 0 &&
		o.scaleX === 1 &&
		o.scaleY === 1 &&
		isValidFillStyleState(o) &&
		isValidSpacing(o.padding) &&
		isValidSpacing(o.gap) &&
		// The width the document holds a flow to (validateFlowDoc), judged by the
		// stated padding as the document's validator judges it.
		isNumber(o.width) &&
		o.width >= calcFlowMinWidth(isNumber(o.padding) ? o.padding : 0) &&
		o.minWidth === readFlowMinWidth(o) &&
		isArray(o.childIds) &&
		o.childIds.every(isString)
	);
};
